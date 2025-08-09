import React from 'react';
import { Modal, View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ScoredPlace } from '../types';

interface Props {
  visible: boolean;
  items: ScoredPlace[];
  onClose: () => void;
  onSelect: (place: ScoredPlace) => void;
}

export default function RecommendationsModal({ visible, items, onClose, onSelect }: Props): React.JSX.Element {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>Recommended for you</Text>
            <TouchableOpacity onPress={onClose} style={styles.iconBtn} accessibilityLabel="Close recommendations">
              <Ionicons name="close" size={22} color="#444" />
            </TouchableOpacity>
          </View>
          <ScrollView style={{ maxHeight: 420 }}>
            {items.length === 0 ? (
              <Text style={styles.empty}>No recommendations in range. Adjust filters.</Text>
            ) : (
              items.map((p) => (
                <TouchableOpacity key={p.id} style={styles.card} onPress={() => onSelect(p)}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle} numberOfLines={1}>{p.name}</Text>
                    <Text style={styles.meta}>
                      {p.rating?.toFixed(1)} ⭐ · {(p.distanceMeters / 1000).toFixed(2)} km · Score {p.score.toFixed(2)}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color="#9CA3AF" />
                </TouchableOpacity>
              ))
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  sheet: { width: '100%', borderRadius: 12, padding: 16, backgroundColor: 'white' },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 18, fontWeight: '700' },
  iconBtn: { padding: 8 },
  empty: { color: '#6B7280', paddingVertical: 12 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E5E7EB' },
  cardTitle: { fontSize: 16, fontWeight: '600', color: '#111827' },
  meta: { color: '#6B7280', marginTop: 2 },
});


