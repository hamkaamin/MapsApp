import React, { useMemo, useState } from 'react';
import { Modal, View, Text, StyleSheet, TouchableOpacity, TextInput, KeyboardAvoidingView, Platform, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { apiService } from '../services/api';
import type { Place } from '../types';

interface Props {
  visible: boolean;
  onClose: () => void;
  onResolved: (place: Place) => void;
}

function parseUrl(url: string): { placeId?: string; lat?: number; lng?: number } | null {
  try {
    const u = new URL(url.trim());
    const params = new URLSearchParams(u.search);

    console.log('Parsing URL:', url);
    console.log('Search params:', [...params.entries()]);
    console.log('Pathname:', u.pathname);

    // Direct place id params
    const placeId =
      params.get('place_id') ||
      params.get('placeId') ||
      params.get('query_place_id') ||
      params.get('destination_place_id') ||
      params.get('origin_place_id') ||
      undefined;
    if (placeId) {
      console.log('Found place_id:', placeId);
      return { placeId };
    }

    // Check for place_id in ftid parameter (common in Google Maps URLs)
    const ftid = params.get('ftid');
    if (ftid && !/^0x[a-fA-F0-9]+$/.test(ftid)) {
      console.log('Found ftid:', ftid);
      return { placeId: ftid };
    }

    const q = params.get('q') || params.get('query') || undefined;
    if (q && q.startsWith('place_id:')) {
      const id = q.replace('place_id:', '').trim();
      console.log('Found place_id in q param:', id);
      return { placeId: id };
    }
    if (q && /-?\d+\.\d+\s*,\s*-?\d+\.\d+/.test(q)) {
      const [latStr, lngStr] = q.split(',');
      const coords = { lat: parseFloat(latStr), lng: parseFloat(lngStr) };
      console.log('Found coordinates in q param:', coords);
      return coords;
    }

    const ll = params.get('ll') || params.get('destination') || undefined;
    if (ll && /-?\d+\.\d+\s*,\s*-?\d+\.\d+/.test(ll)) {
      const [latStr, lngStr] = ll.split(',');
      const coords = { lat: parseFloat(latStr), lng: parseFloat(lngStr) };
      console.log('Found coordinates in ll param:', coords);
      return coords;
    }

    // Path-style coordinates: /@-7.123,112.456,15z or /place/Name/@-7.123,112.456,15z
    const pathMatch = u.pathname.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (pathMatch) {
      const coords = { lat: parseFloat(pathMatch[1]), lng: parseFloat(pathMatch[2]) };
      console.log('Found coordinates in path:', coords);
      return coords;
    }

    // Look for /maps/place/Name/data=... pattern or just /data=... pattern
    const dataMatch = u.pathname.match(/\/data=([^\/\?&]+)/) || 
                     (u.search && u.search.match(/data=([^&]+)/));
    if (dataMatch) {
      try {
        // Try to decode the data parameter which might contain coordinates
        const decoded = decodeURIComponent(dataMatch[1]);
        console.log('Decoded data param:', decoded);
        
        // Look for coordinates in the Google Maps data format !3d(lat)!4d(lng) 
        const coordMatch = decoded.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
        if (coordMatch) {
          const coords = { lat: parseFloat(coordMatch[1]), lng: parseFloat(coordMatch[2]) };
          console.log('Extracted coordinates from data param:', coords);
          return coords;
        }
        
        // Also try the format with m1 and m2 parameters
        const altCoordMatch = decoded.match(/!1m\d+!1m\d+!1s0x[a-fA-F0-9]+:0x[a-fA-F0-9]+!2m\d+!1d(-?\d+\.\d+)!2d(-?\d+\.\d+)/);
        if (altCoordMatch) {
          const coords = { lat: parseFloat(altCoordMatch[1]), lng: parseFloat(altCoordMatch[2]) };
          console.log('Extracted coordinates from alt format:', coords);
          return coords;
        }
        
        // Look for regular place_id format (skip hex format)
        const idMatch = decoded.match(/1s([A-Za-z0-9_-]+)/) && !decoded.match(/0x[a-fA-F0-9]+/);
        if (idMatch) {
          console.log('Found place_id in data param:', idMatch[1]);
          return { placeId: idMatch[1] };
        }
        
        console.log('Skipping hex place_id, no coordinates found in data');
      } catch (e) {
        console.log('Failed to decode data param:', e);
      }
    }
    
    // Extract readable place query from path for later text search fallback
    const placeNameMatch = u.pathname.match(/\/maps\/place\/([^\/]+)/);
    if (placeNameMatch) {
      const placeName = decodeURIComponent(placeNameMatch[1]);
      console.log('Place name from path:', placeName);
    }

    console.log('No valid data found in URL');
    return null;
  } catch (e) {
    console.log('Error parsing URL:', e);
    return null;
  }
}

export default function OpenLinkModal({ visible, onClose, onResolved }: Props) {
  const [value, setValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const isDisabled = useMemo(() => !value.trim() || isLoading, [value, isLoading]);

  async function expandIfShortLink(url: string): Promise<string | null> {
    try {
      const lower = url.toLowerCase();
      const isShort = /(maps\.app\.goo\.gl|goo\.gl\/maps|g\.page\.link|g\.co\/maps)/.test(lower);
      if (!isShort) return url;
      const resp = await fetch(url, { method: 'GET' });
      const finalUrl = resp.url || url;
      // Try final URL first
      let expanded: string | null = finalUrl;
      const text = await resp.text();
      // Look for meta tags with full URL
      const metaHttps = text.match(/content=["'](https?:\/\/www\.google\.com\/maps[^"']+)["']/i);
      if (metaHttps && metaHttps[1]) expanded = metaHttps[1];
      const metaCustom = text.match(/content=["'](comgooglemapsurl:\/\/www\.google\.com\/maps[^"']+)["']/i);
      if (metaCustom && metaCustom[1]) expanded = metaCustom[1].replace('comgooglemapsurl://', 'https://');
      // Fallback: any google maps url in body
      if (!expanded) {
        const raw = text.match(/https?:\/\/www\.google\.com\/maps[^"']+/i);
        if (raw && raw[0]) expanded = raw[0];
      }
      return expanded;
    } catch {
      return null;
    }
  }

  async function handleOpen() {
    setErrorText(null);
    setIsLoading(true);
    
    try {
      let input = value.trim();
      if (/^comgooglemapsurl:/.test(input)) input = input.replace('comgooglemapsurl://', 'https://');
      
      console.log('Original input:', input);
      let parsed = parseUrl(input);
      let expandedUrl: string | null = null;
      console.log('First parse result:', parsed);
      
      if (!parsed) {
        console.log('Expanding short link...');
        expandedUrl = await expandIfShortLink(input);
        console.log('Expanded URL:', expandedUrl);
        if (expandedUrl && expandedUrl !== input) {
          parsed = parseUrl(expandedUrl);
          console.log('Parse after expansion:', parsed);
        }
      }
      
      const extractPlaceQuery = (urlStr: string): string | null => {
        try {
          const u = new URL(urlStr);
          const m = u.pathname.match(/\/maps\/place\/([^/]+)/);
          if (m && m[1]) return decodeURIComponent(m[1]).replace(/\+/g, ' ');
          return null;
        } catch {
          return null;
        }
      };

      if (!parsed) {
        // Try to build a human-readable query from the expanded URL or input
        const fallbackQuery = (expandedUrl && extractPlaceQuery(expandedUrl)) || extractPlaceQuery(input);
        if (fallbackQuery && fallbackQuery.length > 3) {
          console.log('Trying text search with query:', fallbackQuery);
          try {
            const { place } = await apiService.searchPlace(fallbackQuery);
            if (place) {
              onResolved(place as Place);
              setValue('');
              onClose();
              return;
            }
          } catch (e) {
            console.log('Text search failed:', e);
          }
        }
        setErrorText('Unsupported link. Paste a Google Maps link with a place_id or coordinates.');
        return;
      }

      if (parsed.placeId) {
        console.log('Using place ID:', parsed.placeId);
        try {
          const { place } = await apiService.getPlaceDetails(parsed.placeId);
          onResolved(place as Place);
        } catch (e) {
          console.log('Place details failed, trying text search...');
          const queryFromExpanded = expandedUrl ? extractPlaceQuery(expandedUrl) : null;
          const queryFromInput = extractPlaceQuery(input);
          const q = queryFromExpanded || queryFromInput;
          if (q) {
            try {
              const { place } = await apiService.searchPlace(q);
              if (place) {
                onResolved(place as Place);
              }
            } catch (err) {
              console.log('Fallback text search failed:', err);
              throw err;
            }
          } else {
            throw e;
          }
        }
        setValue('');
        onClose();
        return;
      }
      
      if (parsed.lat != null && parsed.lng != null) {
        console.log('Using coordinates:', parsed.lat, parsed.lng);
        const { places } = await apiService.getNearbyPlaces(parsed.lat, parsed.lng, 150, 'restaurant');
        const first = Array.isArray(places) && places.length ? places[0] : null;
        if (first) {
          onResolved(first as Place);
          setValue('');
          onClose();
          return;
        }
        // fallback to create a bare place
        const fallback: Place = {
          id: `${parsed.lat},${parsed.lng}`,
          name: 'Pinned location',
          latitude: parsed.lat,
          longitude: parsed.lng,
          rating: 0,
          category: '',
          description: '',
        } as Place;
        onResolved(fallback);
        setValue('');
        onClose();
        return;
      }
    } catch (error) {
      console.log('Error in handleOpen:', error);
      setErrorText(`Error: ${error instanceof Error ? error.message : 'Unknown error'}`);
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.select({ ios: 'padding', android: undefined })} style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.rowBetween}>
            <Text style={styles.title}>Open from Link</Text>
            <TouchableOpacity onPress={onClose} style={styles.iconBtn} accessibilityLabel="Close">
              <Ionicons name="close" size={22} color="#444" />
            </TouchableOpacity>
          </View>
          <View style={styles.inputRow}>
            <Ionicons name="link-outline" size={18} color="#6B7280" />
            <TextInput
              style={styles.input}
              placeholder="Paste Google Maps link (supports place_id or coordinates)"
              value={value}
              onChangeText={setValue}
              keyboardType="url"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
          <TouchableOpacity style={[styles.primaryBtn, isDisabled && { opacity: 0.6 }]} disabled={isDisabled} onPress={handleOpen}>
            {isLoading ? <ActivityIndicator color="#fff" /> : (
              <>
                <Ionicons name="open" size={18} color="#fff" />
                <Text style={styles.primaryBtnText}>Open</Text>
              </>
            )}
          </TouchableOpacity>
          {errorText ? <Text style={[styles.helper, { color: '#EF4444' }]}>{errorText}</Text> : (
            <Text style={styles.helper}>Examples supported: place_id in URL, q=lat,lng, @lat,lng in path, ll=lat,lng</Text>
          )}
        </View>
      </KeyboardAvoidingView>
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


