import React from 'react';
import { Modal, View, Text, TouchableOpacity, FlatList, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { Favorite } from '../types';

interface Props {
  visible: boolean;
  items: Favorite[];
  onClose: () => void;
  onSelect: (item: Favorite) => void;
  onRemove: (id: string) => void;
}

export default function FavoritesListModal({ visible, items, onClose, onSelect, onRemove }: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.iconBtn}>
            <Ionicons name="close" size={22} color="#444" />
          </TouchableOpacity>
          <Text style={styles.title}>Favorites</Text>
          <View style={styles.iconBtn} />
        </View>
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          ItemSeparatorComponent={() => <View style={styles.sep} />}
          renderItem={({ item }) => (
            <Pressable style={styles.row} onPress={() => onSelect(item)} accessibilityLabel={`Open ${item.name}`}>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{item.name}</Text>
                <Text style={styles.sub}>{item.address}</Text>
              </View>
              <TouchableOpacity style={styles.smallBtn} onPress={() => onSelect(item)} accessibilityLabel={`Go to ${item.name}`}>
                <Ionicons name="navigate" size={18} color="white" />
              </TouchableOpacity>
              <TouchableOpacity style={[styles.smallBtn, { backgroundColor: '#EF4444' }]} onPress={() => onRemove(item.id)} accessibilityLabel={`Remove ${item.name}`}>
                <Ionicons name="trash" size={18} color="white" />
              </TouchableOpacity>
            </Pressable>
          )}
          ListEmptyComponent={() => (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>No favorites yet</Text>
            </View>
          )}
        />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.25)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: 'white', borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: '88%' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingTop: 50, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: '#eee' },
  iconBtn: { padding: 8 },
  title: { fontSize: 18, fontWeight: '600', color: '#222' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  name: { fontSize: 16, fontWeight: '600', color: '#111' },
  sub: { color: '#666', marginTop: 2, fontSize: 12 },
  sep: { height: 1, backgroundColor: '#F3F4F6' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  emptyText: { color: '#888' },
  smallBtn: { backgroundColor: '#2563EB', padding: 8, borderRadius: 8 },
});


