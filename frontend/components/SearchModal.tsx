import React, { useMemo, useState } from 'react';
import { Modal, View, Text, StyleSheet, TouchableOpacity, TextInput, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { apiService } from '../services/api';
import type { Place } from '../types';

interface Props {
  visible: boolean;
  onClose: () => void;
  onResolved: (place: Place) => void;
}

export default function SearchModal({ visible, onClose, onResolved }: Props): React.JSX.Element {
  const [value, setValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const isDisabled = useMemo(() => !value.trim() || isLoading, [value, isLoading]);

  async function handleSearch() {
    setErrorText(null);
    setIsLoading(true);
    try {
      const query = value.trim();
      const { place } = await apiService.searchPlace(query);
      if (place) {
        onResolved(place as Place);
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
              onChangeText={setValue}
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
            <Text style={styles.helper}>Uses Google Places text search under the hood</Text>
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
});


