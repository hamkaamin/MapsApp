import React, { useMemo, useState } from 'react';
import { Modal, View, Text, StyleSheet, TouchableOpacity, useColorScheme } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import type { Filters } from '../types';

interface Props {
  visible: boolean;
  initialFilters: Filters;
  onClose: () => void;
  onApply: (next: Filters) => void;
}

const CATEGORIES: Array<Filters['category']> = ['restaurant', 'cafe', 'bakery'];
const SORTS: Array<Filters['sortBy']> = ['score', 'distance', 'rating'];

export default function FiltersModal({ visible, initialFilters, onClose, onApply }: Props): React.JSX.Element {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';
  const [category, setCategory] = useState<Filters['category']>(initialFilters.category);
  const [minRating, setMinRating] = useState<number>(initialFilters.minRating);
  const [maxDistanceMeters, setMaxDistanceMeters] = useState<number>(initialFilters.maxDistanceMeters);
  const [sortBy, setSortBy] = useState<Filters['sortBy']>(initialFilters.sortBy);

  React.useEffect(() => {
    if (!visible) return;
    setCategory(initialFilters.category);
    setMinRating(initialFilters.minRating);
    setMaxDistanceMeters(initialFilters.maxDistanceMeters);
    setSortBy(initialFilters.sortBy);
  }, [visible, initialFilters]);

  const distanceKm = useMemo(() => Math.round(maxDistanceMeters / 100) / 10, [maxDistanceMeters]);

  function handleApply() {
    onApply({ category, minRating: Math.round(minRating * 10) / 10, maxDistanceMeters, sortBy });
  }

  const chipBg = isDark ? '#1F2937' : '#F3F4F6';
  const chipActive = isDark ? '#2563EB' : '#2563EB';
  const textColor = isDark ? '#E5E7EB' : '#111827';
  const subText = isDark ? '#9CA3AF' : '#6B7280';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: isDark ? '#111827' : 'white' }]}>
          <View style={styles.headerRow}>
            <Text style={[styles.title, { color: textColor }]}>Filters</Text>
            <TouchableOpacity onPress={onClose} style={styles.iconBtn} accessibilityLabel="Close filters">
              <Ionicons name="close" size={22} color={isDark ? '#E5E7EB' : '#444'} />
            </TouchableOpacity>
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: textColor }]}>Category</Text>
            <View style={styles.rowWrap}>
              {CATEGORIES.map((c) => (
                <TouchableOpacity
                  key={c}
                  style={[styles.chip, { backgroundColor: category === c ? chipActive : chipBg, borderColor: isDark ? '#1F2937' : '#E5E7EB' }]}
                  onPress={() => setCategory(c)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: category === c }}
                >
                  <Text style={{ color: category === c ? 'white' : textColor, fontWeight: '600', textTransform: 'capitalize' }}>{c}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: textColor }]}>Minimum Rating</Text>
            <Text style={[styles.helper, { color: subText }]}>{minRating.toFixed(1)}+</Text>
            <Slider
              value={minRating}
              onValueChange={setMinRating}
              minimumValue={0}
              maximumValue={5}
              step={0.5}
              minimumTrackTintColor="#2563EB"
              maximumTrackTintColor={isDark ? '#374151' : '#E5E7EB'}
              thumbTintColor="#2563EB"
              accessibilityLabel="Minimum rating slider"
            />
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: textColor }]}>Max Distance</Text>
            <Text style={[styles.helper, { color: subText }]}>{distanceKm.toFixed(1)} km</Text>
            <Slider
              value={maxDistanceMeters}
              onValueChange={(v) => setMaxDistanceMeters(Math.round(v))}
              minimumValue={200}
              maximumValue={5000}
              step={50}
              minimumTrackTintColor="#10B981"
              maximumTrackTintColor={isDark ? '#374151' : '#E5E7EB'}
              thumbTintColor="#10B981"
              accessibilityLabel="Maximum distance slider"
            />
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: textColor }]}>Sort By</Text>
            <View style={styles.rowWrap}>
              {SORTS.map((s) => (
                <TouchableOpacity
                  key={s}
                  style={[styles.chip, { backgroundColor: sortBy === s ? chipActive : chipBg, borderColor: isDark ? '#1F2937' : '#E5E7EB' }]}
                  onPress={() => setSortBy(s)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: sortBy === s }}
                >
                  <Text style={{ color: sortBy === s ? 'white' : textColor, fontWeight: '600', textTransform: 'capitalize' }}>{s}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <TouchableOpacity style={styles.primaryBtn} onPress={handleApply} accessibilityLabel="Apply filters">
            <Ionicons name="checkmark" size={18} color="#fff" />
            <Text style={styles.primaryBtnText}>Apply</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  sheet: { width: '100%', borderRadius: 12, padding: 16 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 18, fontWeight: '700' },
  iconBtn: { padding: 8 },
  section: { marginTop: 16 },
  sectionTitle: { fontSize: 16, fontWeight: '600' },
  helper: { fontSize: 12, marginTop: 4 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  primaryBtn: { marginTop: 18, backgroundColor: '#2563EB', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, borderRadius: 8 },
  primaryBtnText: { color: 'white', fontWeight: '700' },
});


