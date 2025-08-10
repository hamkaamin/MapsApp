import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, View, Text, StyleSheet, TouchableOpacity, TextInput, ActivityIndicator, FlatList } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { apiService } from '../services/api';
import type { Place, Region, Filters } from '../types';

interface Props {
  visible: boolean;
  onClose: () => void;
  onResolved: (place: Place) => void;
  region?: Region | null;
  filters?: Filters;
  hasAppliedFilters?: boolean;
}

export default function SearchModal({ visible, onClose, onResolved, region, filters, hasAppliedFilters }: Props): React.JSX.Element {
  const [value, setValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const isDisabled = useMemo(() => !value.trim() || isLoading, [value, isLoading]);
  const [suggestions, setSuggestions] = useState<Place[]>([]);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function haversineDistanceMeters(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
    const toRad = (x: number) => (x * Math.PI) / 180;
    const R = 6371000;
    const dLat = toRad(b.latitude - a.latitude);
    const dLng = toRad(b.longitude - a.longitude);
    const lat1 = toRad(a.latitude);
    const lat2 = toRad(b.latitude);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  function applyFilters(input: Place[]): Place[] {
    if (!hasAppliedFilters || !filters) return input;
    const origin = region ? { latitude: region.latitude, longitude: region.longitude } : null;
    return input
      .map((p) => {
        const distanceMeters = origin ? haversineDistanceMeters(origin, { latitude: p.latitude, longitude: p.longitude }) : Number.POSITIVE_INFINITY;
        return { ...p, distanceMeters } as Place & { distanceMeters: number };
      })
      .filter((p) => (filters.category ? p.type === filters.category : true))
      .filter((p) => (origin ? (filters.maxDistanceMeters ? (p as any).distanceMeters <= filters.maxDistanceMeters : true) : true))
      .filter((p) => (filters.minRating ? (p.rating || 0) >= filters.minRating : true))
      .sort((a: any, b: any) => {
        if (!filters) return 0;
        if (filters.sortBy === 'distance') return (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity);
        if (filters.sortBy === 'rating') return (b.rating || 0) - (a.rating || 0);
        const ratingDiff = (b.rating || 0) - (a.rating || 0);
        if (ratingDiff !== 0) return ratingDiff;
        return (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity);
      })
      .map((p) => {
        const { distanceMeters, ...rest } = p as any;
        return rest as Place;
      });
  }

  async function handleSearch() {
    setErrorText(null);
    setIsLoading(true);
    try {
      const query = value.trim();
      const opts = region ? { latitude: region.latitude, longitude: region.longitude, radius: region.latitudeDelta * 111_000 } : undefined;
      const { places } = await apiService.searchPlace(query, opts);
      const filtered = Array.isArray(places) ? applyFilters(places as Place[]) : [];
      if (filtered.length) {
        onResolved(filtered[0] as Place);
        setValue('');
        onClose();
        return;
      }
      setErrorText('No results found');
    } catch (e: any) {
      setErrorText(e?.message || 'Search failed');
    } finally {
      setIsLoading(false);
    }
  }

  function triggerSuggest(text: string) {
    setValue(text);
    setErrorText(null);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      const q = text.trim();
      if (!q) {
        setSuggestions([]);
        return;
      }
      try {
        const opts = region ? { latitude: region.latitude, longitude: region.longitude, radius: region.latitudeDelta * 111_000 } : undefined;
        const { places } = await apiService.searchPlace(q, opts);
        const filtered = Array.isArray(places) ? applyFilters(places as Place[]) : [];
        setSuggestions(filtered.slice(0, 8));
      } catch {
        setSuggestions([]);
      }
    }, 250);
  }

  useEffect(() => {
    if (!visible) {
      setSuggestions([]);
      setValue('');
      setIsLoading(false);
      setErrorText(null);
    }
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.rowBetween}>
            <Text style={styles.title}>Search Place</Text>
            <TouchableOpacity onPress={onClose} style={styles.iconBtn} accessibilityLabel="Close">
              <Ionicons name="close" size={22} color="#444" />
            </TouchableOpacity>
          </View>
          <View style={styles.inputRow}>
            <Ionicons name="search" size={18} color="#6B7280" />
            <TextInput
              style={styles.input}
              placeholder="Search by name, e.g. 'Cafe near me'"
              value={value}
              onChangeText={triggerSuggest}
              returnKeyType="search"
              onSubmitEditing={handleSearch}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
          <TouchableOpacity style={[styles.primaryBtn, isDisabled && { opacity: 0.6 }]} disabled={isDisabled} onPress={handleSearch}>
            {isLoading ? <ActivityIndicator color="#fff" /> : (
              <>
                <Ionicons name="search" size={18} color="#fff" />
                <Text style={styles.primaryBtnText}>Search</Text>
              </>
            )}
          </TouchableOpacity>
          {errorText ? <Text style={[styles.helper, { color: '#EF4444' }]}>{errorText}</Text> : (
            <Text style={styles.helper}>Suggestions ordered by relevance, biased to your current map area</Text>
          )}

          <FlatList
            data={suggestions}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            ItemSeparatorComponent={() => <View style={styles.sep} />}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.suggestRow}
                onPress={() => {
                  onResolved(item);
                  setValue('');
                  setSuggestions([]);
                  onClose();
                }}
                accessibilityLabel={`Select ${item.name}`}
              >
                <Ionicons name="location-outline" size={18} color="#6B7280" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.suggestTitle} numberOfLines={1}>{item.name}</Text>
                  {!!item.address && <Text style={styles.suggestSub} numberOfLines={1}>{item.address}</Text>}
                </View>
                {!!item.rating && <Text style={styles.rating}>{item.rating.toFixed(1)}⭐</Text>}
              </TouchableOpacity>
            )}
            ListEmptyComponent={null}
            style={{ maxHeight: 280, marginTop: 8 }}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  sheet: { backgroundColor: 'white', width: '100%', borderRadius: 12, padding: 16, gap: 12 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 18, fontWeight: '600', color: '#111827' },
  iconBtn: { padding: 8 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 8, paddingHorizontal: 10 },
  input: { flex: 1, paddingVertical: 10, fontSize: 14 },
  primaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#2563EB', paddingVertical: 12, borderRadius: 8 },
  primaryBtnText: { color: 'white', fontWeight: '700' },
  helper: { color: '#6B7280', fontSize: 12 },
  sep: { height: 1, backgroundColor: '#E5E7EB' },
  suggestRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  suggestTitle: { fontSize: 14, fontWeight: '600', color: '#111827' },
  suggestSub: { fontSize: 12, color: '#6B7280' },
  rating: { fontSize: 12, color: '#6B7280' },
});


