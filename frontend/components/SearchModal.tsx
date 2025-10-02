import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, View, Text, StyleSheet, TouchableOpacity, TextInput, ActivityIndicator, FlatList, ScrollView, Keyboard } from 'react-native';
import * as Haptics from 'expo-haptics';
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
  const latestRequestId = useRef(0);
  const isSocial = useMemo(() => {
    try { const u = new URL(value.trim()); return /instagram\.com|tiktok\.com|youtube\.com|youtu\.be|twitter\.com|x\.com|facebook\.com/.test(u.hostname); } catch { return false; }
  }, [value]);
  const [showDebug, setShowDebug] = useState(false);
  const [debugInfo, setDebugInfo] = useState<
    | null
    | {
        igKeywords?: string[];
        candidates?: string[];
        geminiCandidates?: string[];
        openaiCandidates?: string[];
        scored?: Array<{ id: string; name: string; score: number; components?: any }>;
        meta?: any;
      }
  >(null);

  function isSocialFromString(input: string): boolean {
    try { const u = new URL(input.trim()); return /instagram\.com|tiktok\.com|youtube\.com|youtu\.be|twitter\.com|x\.com|facebook\.com/.test(u.hostname); } catch { return false; }
  }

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

  function sanitizeDebugText(input?: string): string {
    if (!input) return '';
    let out = String(input);
    // strip common HTML entities (including odd hex forms like &x2705;)
    out = out.replace(/&[#a-zA-Z0-9x]+;/g, ' ');
    // drop lines that contain only 1-2 letter tokens/bullets
    const lines = out.split(/[\r\n]+/).map((l) => l.trim());
    const filtered = lines.filter((l) => {
      const tokens = l.split(/\s+/).filter(Boolean);
      const hasMeaningful = tokens.some((t) => t.length >= 3);
      return hasMeaningful;
    });
    out = filtered.join(' ');
    out = out.replace(/\s+/g, ' ').trim();
    if (out.length > 280) out = `${out.slice(0, 280)}…`;
    return out;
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
      try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch {}
      Keyboard.dismiss();
      const requestId = ++latestRequestId.current;
      const query = value.trim();
      const opts = region ? { latitude: region.latitude, longitude: region.longitude, radius: region.latitudeDelta * 111_000 } : undefined;
      let filtered: Place[] = [];
      if (isSocial) {
        const payload = { url: query, ...(opts || {}), debug: true } as any;
        const resp = await apiService.resolveSocialLink(payload);
        const { suggestions: suggs, meta, debug } = resp || {};

        let igKeywords: string[] | undefined;
        try {
          const ig = await apiService.igKeywords({ url: query, limit: 12, debug: false });
          igKeywords = Array.isArray(ig?.keywords) ? ig.keywords : undefined;
        } catch {}

        // Fallback: derive lightweight keywords from candidates if IG keywords empty
        let fallbackKeywords: string[] | undefined;
        if ((!igKeywords || igKeywords.length === 0) && Array.isArray(debug?.candidates) && debug.candidates.length) {
          const stop = new Set(['an', 'ul', 'in', 'dan', 'yang', 'the', 'and', 'or']);
          const phr = (debug.candidates as string[])
            .map((s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim())
            .filter((s) => s.length >= 3);
          const dedup = [...new Set(phr)];
          fallbackKeywords = dedup
            .flatMap((p) => p.split(' ').length >= 2 ? [p] : [])
            .filter((p) => !stop.has(p))
            .slice(0, 12);
        }

        const toShow = (igKeywords && igKeywords.length ? igKeywords : fallbackKeywords);
        if (debug || meta || (toShow && toShow.length)) setDebugInfo({ igKeywords: toShow, candidates: debug?.candidates, geminiCandidates: debug?.geminiCandidates, openaiCandidates: debug?.openaiCandidates, scored: debug?.scored, meta }); else setDebugInfo(null);
        filtered = Array.isArray(suggs) ? applyFilters((suggs as Place[])) : [];
      } else {
        const { places } = await apiService.searchPlace(query, opts);
        filtered = Array.isArray(places) ? applyFilters(places as Place[]) : [];
        setDebugInfo(null);
      }
      if (requestId === latestRequestId.current) {
        if (filtered.length) {
          setSuggestions(filtered.slice(0, 5));
        } else {
          setSuggestions([]);
          setErrorText('No results found');
        }
      }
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
      const requestId = ++latestRequestId.current;
      const q = text.trim();
      if (!q) {
        setSuggestions([]);
        return;
      }
      try {
        const opts = region ? { latitude: region.latitude, longitude: region.longitude, radius: region.latitudeDelta * 111_000 } : undefined;
        let filtered: Place[] = [];
        if (isSocialFromString(q)) {
          const payload = { url: q, ...(opts || {}) } as any;
          const { suggestions: suggs } = await apiService.resolveSocialLink(payload);
          filtered = Array.isArray(suggs) ? (suggs as Place[]) : [];
        } else {
          const { places } = await apiService.searchPlace(q, opts);
          // While typing, show raw top matches (don't apply filters to avoid over-restricting suggestions)
          filtered = Array.isArray(places) ? (places as Place[]) : [];
        }
        if (requestId === latestRequestId.current) {
          setSuggestions(filtered.slice(0, 5));
        }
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
      setShowDebug(false);
      setDebugInfo(null);
    }
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.rowBetween}>
            <Text style={styles.title}>Search Place</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              {isSocial && (
                <TouchableOpacity onPress={() => setShowDebug((v) => !v)} style={styles.iconBtn} accessibilityLabel="Toggle debug">
                  <Ionicons name={showDebug ? 'bug' : 'bug-outline'} size={20} color="#888" />
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={onClose} style={styles.iconBtn} accessibilityLabel="Close">
                <Ionicons name="close" size={22} color="#444" />
              </TouchableOpacity>
            </View>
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
                  try { Haptics.selectionAsync(); } catch {}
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
            style={{ maxHeight: 220, marginTop: 8 }}
          />

          {showDebug && isSocial && debugInfo && (
            <ScrollView style={[styles.debugBox, { maxHeight: 300 }]} nestedScrollEnabled>
              <Text style={styles.debugTitle}>Resolver Debug</Text>
              {!!debugInfo?.igKeywords?.length && (
                <View style={{ marginTop: 6, marginBottom: 8 }}>
                  <Text style={styles.debugSubtitle}>LLM keywords:</Text>
                  <View style={styles.keywordWrap}>
                    {debugInfo.igKeywords!.filter((k) => (k?.length || 0) >= 3).map((k, idx) => (
                      <View key={`${k}-${idx}`} style={styles.keywordChip}>
                        <Text style={styles.keywordText}>{k}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}
              {!!debugInfo?.meta?.source && (
                <Text style={styles.debugLine}>meta.source: {String(debugInfo.meta.source)}</Text>
              )}
              {!!debugInfo?.meta?.title && (
                <Text style={styles.debugLine}>meta.preview: {sanitizeDebugText(debugInfo.meta.title)}</Text>
              )}
              {!!debugInfo?.geminiCandidates?.length && (
                <View style={{ marginTop: 6, marginBottom: 8 }}>
                  <Text style={styles.debugSubtitle}>Gemini Candidates:</Text>
                  {debugInfo.geminiCandidates!.map((c, idx) => (
                    <Text key={`gemini-${idx}`} style={styles.debugLine}>- {c}</Text>
                  ))}
                </View>
              )}
              {!!debugInfo?.openaiCandidates?.length && (
                <View style={{ marginTop: 6, marginBottom: 8 }}>
                  <Text style={styles.debugSubtitle}>OpenAI Candidates:</Text>
                  {debugInfo.openaiCandidates!.map((c, idx) => (
                    <Text key={`openai-${idx}`} style={styles.debugLine}>- {c}</Text>
                  ))}
                </View>
              )}
              {!!debugInfo?.candidates?.length && (
                <View style={{ marginTop: 6, marginBottom: 8 }}>
                  <Text style={styles.debugSubtitle}>Merged Candidates:</Text>
                  {debugInfo.candidates!.map((c, idx) => (
                    <Text key={idx} style={styles.debugLine}>- {c}</Text>
                  ))}
                </View>
              )}
              {!!debugInfo?.scored?.length && (
                <View style={{ marginBottom: 4 }}>
                  <Text style={styles.debugSubtitle}>Scored (pre-filter):</Text>
                  {debugInfo.scored!.map((s, idx) => (
                    <Text key={idx} style={styles.debugLine}>
                      [{s.components?.query || 'q'}] {s.name} — {s.score.toFixed(3)} {s.components?.distanceMeters != null ? `• ${(s.components.distanceMeters/1000).toFixed(2)} km` : ''}
                    </Text>
                  ))}
                </View>
              )}
            </ScrollView>
          )}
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
  debugBox: { marginTop: 10, padding: 10, borderRadius: 8, backgroundColor: '#F3F4F6' },
  debugTitle: { fontWeight: '700', color: '#111827' },
  debugSubtitle: { marginTop: 4, fontWeight: '600', color: '#374151' },
  debugLine: { color: '#374151', fontSize: 12, marginTop: 2 },
  keywordWrap: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 },
  keywordChip: { backgroundColor: '#E5E7EB', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4, marginRight: 6, marginTop: 6 },
  keywordText: { fontSize: 12, color: '#111827' },
});


