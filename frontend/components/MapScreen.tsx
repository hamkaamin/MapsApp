import React, { useState, useEffect, useRef, useContext, useMemo } from 'react';
import { StyleSheet, View, Text, Alert, ActivityIndicator, TouchableOpacity } from 'react-native';
import MapView, { Marker, Callout, PROVIDER_GOOGLE, LatLng, Region, LongPressEvent } from 'react-native-maps';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { apiService } from '../services/api';
import { FavoritesContext } from '../context/favorites-context';
import PlaceDetailsModal from './PlaceDetailsModal';
import FavoritesListModal from './FavoritesListModal';
import SearchModal from './SearchModal';
import FiltersModal from './FiltersModal';
import type { Place, Filters, ScoredPlace } from '../types';

export default function MapScreen(): React.JSX.Element {
  const { items: favoriteItems, addFavorite, removeFavorite, isFavorite } = useContext(FavoritesContext);
  const [location, setLocation] = useState<Region | null>(null);
  const [region, setRegion] = useState<Region | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nearbyPlaces, setNearbyPlaces] = useState<Place[]>([]);
  const [showPlaces, setShowPlaces] = useState(false);
  const [selectedPlace, setSelectedPlace] = useState<Place | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [trafficEnabled] = useState(false);
  const [droppedPin, setDroppedPin] = useState<LatLng | null>(null);
  const [selectedPoi, setSelectedPoi] = useState<{ coordinate: LatLng; name?: string; placeId?: string } | null>(null);
  const [isFetchingDetails, setIsFetchingDetails] = useState(false);
  const [favoritesVisible, setFavoritesVisible] = useState(false);
  const [searchVisible, setSearchVisible] = useState(false);
  const fnbDisabled = true;
  const [filtersVisible, setFiltersVisible] = useState(false);
  const [filters, setFilters] = useState<Filters>({ category: 'restaurant', minRating: 0, maxDistanceMeters: 1500, sortBy: 'score' });
  const [hasAppliedFilters, setHasAppliedFilters] = useState(false);

  const mapRef = useRef<MapView | null>(null);

  useEffect(() => {
    getCurrentLocation();
  }, []);

  async function getCurrentLocation() {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setErrorMsg('Permission to access location was denied');
        setLoading(false);
        return;
      }

      const currentLocation = await Location.getCurrentPositionAsync({});
      const userLocation: Region = {
        latitude: currentLocation.coords.latitude,
        longitude: currentLocation.coords.longitude,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      };

      setLocation(userLocation);
      setRegion(userLocation);
      setLoading(false);

      testApiConnection(userLocation.latitude, userLocation.longitude);
    } catch (error: any) {
      setErrorMsg('Error getting location: ' + error.message);
      setLoading(false);
    }
  }

  async function testApiConnection(lat: number, lng: number) {
    try {
      const healthResponse = await apiService.getHealth();
      console.log('Backend health:', healthResponse);

      const initialType = hasAppliedFilters ? filters.category : undefined;
      const placesResponse = await apiService.getNearbyPlaces(lat, lng, filters.maxDistanceMeters, initialType);
      console.log('Nearby places:', placesResponse);
      setNearbyPlaces((placesResponse.places || []) as Place[]);
    } catch (error: any) {
      console.log('API connection error:', error.message);
    }
  }

  function handleMapPress() {
    setSelectedPoi(null);
  }

  function handleMapLongPress(event: LongPressEvent) {
    const { latitude, longitude } = event.nativeEvent.coordinate;
    setDroppedPin({ latitude, longitude });
    Alert.alert('Dropped Pin', `Lat: ${latitude.toFixed(6)}, Lng: ${longitude.toFixed(6)}`, [
      { text: 'Dismiss', style: 'cancel' },
      { text: 'Save as Favorite', onPress: () => saveFavorite(latitude, longitude) },
    ]);
  }

  async function saveFavorite(lat: number, lng: number) {
    try {
      const favoriteData = { name: 'Selected Location', latitude: lat, longitude: lng, description: 'Location saved from map' };
      const response = await apiService.saveFavorite(favoriteData);
      Alert.alert('Success', 'Location saved as favorite!');
      console.log('Saved favorite:', response);
    } catch (error: any) {
      Alert.alert('Error', 'Failed to save favorite: ' + error.message);
    }
  }

  function togglePlaces() {
    if (fnbDisabled) return;
    setShowPlaces((v) => !v);
  }

  function handleMarkerPress(place: Place) {
    setSelectedPlace(place);
    setModalVisible(true);
  }

  async function handlePoiClick(event: any) {
    const { coordinate, name, placeId } = event.nativeEvent;
    setSelectedPoi({ coordinate, name, placeId });
    try {
      setIsFetchingDetails(true);
      const { place } = await apiService.getPlaceDetails(placeId);
      const normalized: Place = {
        id: place.id,
        latitude: place.latitude,
        longitude: place.longitude,
        name: place.name || name,
        rating: place.rating ?? 0,
        totalRatings: place.totalRatings ?? 0,
        priceLevel: place.priceLevel ?? undefined,
        address: place.address || '',
        phone: place.phone || '',
        isOpen: place.isOpen ?? undefined,
        hours: place.hours || '',
        category: '',
        description: '',
        type: undefined,
      };
      setSelectedPlace(normalized);
      setModalVisible(true);
    } catch (err: any) {
      Alert.alert('Error', 'Failed to load place details.');
      console.log('[POI details] error:', err?.message);
    } finally {
      setIsFetchingDetails(false);
    }
  }

  function handleRegionChangeComplete(nextRegion: Region) {
    setRegion(nextRegion);
  }

  function handleRecenter() {
    if (!location || !mapRef.current) return;
    mapRef.current.animateToRegion(location, 350);
  }

  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

  function getApproxZoom() {
    if (!region) return null;
    const zoom = Math.log2(360 / region.latitudeDelta);
    return Math.round(zoom * 10) / 10;
  }

  function handleCloseModal() {
    setModalVisible(false);
    setSelectedPlace(null);
  }

  function handleAddToFavorites(place: Place) {
    const id = place.id || `${place.latitude},${place.longitude}`;
    if (isFavorite(id)) {
      removeFavorite(id);
      Alert.alert('Removed', `${place.name} removed from favorites`);
      return;
    }
    const favoriteData = {
      id,
      name: place.name,
      latitude: place.latitude,
      longitude: place.longitude,
      address: place.address,
      rating: place.rating,
    };
    addFavorite(favoriteData);
    Alert.alert('Saved', `${place.name} added to favorites!`);
  }

  const getMarkerColor = (type?: string) => {
    switch (type) {
      case 'restaurant':
        return '#FF6B6B';
      case 'cafe':
        return '#4ECDC4';
      case 'bakery':
        return '#FFE066';
      default:
        return '#FF6B6B';
    }
  };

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

  const filteredPlaces: ScoredPlace[] = useMemo(() => {
    if (!region) return [];
    const origin = { latitude: region.latitude, longitude: region.longitude };
    const inRangeBase = nearbyPlaces.map((p) => {
      const distanceMeters = haversineDistanceMeters(origin, { latitude: p.latitude, longitude: p.longitude });
      return { ...p, distanceMeters, score: 0 } as ScoredPlace;
    });

    const inRange = (hasAppliedFilters ? inRangeBase.filter((p) => (filters.category ? p.type === filters.category : true)) : inRangeBase)
      .map((p) => {
        return { ...p } as ScoredPlace;
      })
      .filter((p) => p.distanceMeters <= (hasAppliedFilters ? filters.maxDistanceMeters : Infinity))
      .filter((p) => (hasAppliedFilters && filters.minRating ? (p.rating || 0) >= filters.minRating : true));

    const maxDist = Math.max(1, ...inRange.map((p) => p.distanceMeters));
    const scored = inRange.map((p) => {
      const normDist = 1 - p.distanceMeters / maxDist; // closer -> higher
      const normRating = Math.min(1, (p.rating || 0) / 5);
      const normPopularity = Math.min(1, (p.totalRatings || 0) / 1000);
      const score = 0.5 * normRating + 0.35 * normDist + 0.15 * normPopularity;
      return { ...p, score } as ScoredPlace;
    });

    const sorted = [...scored].sort((a, b) => {
      if (!hasAppliedFilters) return a.distanceMeters - b.distanceMeters; // default by proximity on first load
      if (filters.sortBy === 'distance') return a.distanceMeters - b.distanceMeters;
      if (filters.sortBy === 'rating') return (b.rating || 0) - (a.rating || 0);
      return b.score - a.score;
    });

    return sorted;
  }, [nearbyPlaces, region, filters]);

  async function refreshNearby() {
    if (!region) return;
    try {
      const resp = await apiService.getNearbyPlaces(region.latitude, region.longitude, filters.maxDistanceMeters, filters.category);
      setNearbyPlaces((resp.places || []) as Place[]);
    } catch (e: any) {
      console.log('refreshNearby failed', e?.message);
    }
  }

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#0066CC" />
        <Text style={styles.loadingText}>Getting your location...</Text>
      </View>
    );
  }

  if (errorMsg) {
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorText}>{errorMsg}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        style={styles.map}
        provider={PROVIDER_GOOGLE}
        initialRegion={location ?? undefined}
        region={region ?? undefined}
        showsUserLocation
        showsMyLocationButton
        showsCompass
        zoomEnabled
        rotateEnabled
        pitchEnabled
        toolbarEnabled
        showsTraffic={trafficEnabled}
        onRegionChangeComplete={handleRegionChangeComplete}
        followsUserLocation
        onPress={handleMapPress}
        onLongPress={handleMapLongPress}
        onPoiClick={handlePoiClick}
      >
        {droppedPin && (
          <Marker coordinate={droppedPin} title="Dropped Pin" description={`${droppedPin.latitude.toFixed(5)}, ${droppedPin.longitude.toFixed(5)}`} />
        )}

        {selectedPoi && (
          <Marker coordinate={selectedPoi.coordinate} title={selectedPoi.name || 'Point of Interest'} description={selectedPoi.placeId} />
        )}

        {showPlaces &&
          nearbyPlaces.map((place) => {
            const isSelected = selectedPlace?.id && selectedPlace.id === place.id;
            if (isSelected) {
              return (
                <Marker
                  key={place.id}
                  coordinate={{ latitude: place.latitude, longitude: place.longitude }}
                  title={place.name}
                  description={`${place.category} • ${place.rating} ⭐ • ${place.isOpen ? 'Open' : 'Closed'}`}
                  pinColor="red"
                />
              );
            }
            return (
              <Marker
                key={place.id}
                coordinate={{ latitude: place.latitude, longitude: place.longitude }}
                title={place.name}
                description={`${place.category} • ${place.rating} ⭐ • ${place.isOpen ? 'Open' : 'Closed'}`}
                pinColor={getMarkerColor(place.type)}
                onPress={() => handleMarkerPress(place)}
                onCalloutPress={() => handleMarkerPress(place)}
                tracksViewChanges={false}
              >
                <View style={[styles.customMarker, { backgroundColor: getMarkerColor(place.type) }]}>
                  <Ionicons name={place.type === 'cafe' ? 'cafe' : place.type === 'bakery' ? 'basket' : 'restaurant'} size={20} color="white" />
                </View>
                <Callout tooltip={false}>
                  <View style={{ maxWidth: 220 }}>
                    <Text style={{ fontWeight: '600', marginBottom: 2 }}>{place.name}</Text>
                    <Text style={{ color: '#555' }}>{place.category} • {place.rating} ⭐</Text>
                    <Text style={{ color: '#007AFF', marginTop: 6 }}>Tap for details</Text>
                  </View>
                </Callout>
              </Marker>
            );
          })}
        {/* Render filtered markers as category-colored nodes (no red pin) */}
        {!showPlaces && filteredPlaces.map((p) => (
          <Marker
            key={`f-${p.id}`}
            coordinate={{ latitude: p.latitude, longitude: p.longitude }}
            title={p.name}
            description={`${(p.distanceMeters/1000).toFixed(2)} km • ${p.rating ?? 0} ⭐`}
            onPress={() => handleMarkerPress(p)}
            tracksViewChanges={false}
          >
            <View style={[styles.filterNode, { backgroundColor: getMarkerColor(p.type) }]} />
          </Marker>
        ))}
      </MapView>

      <View style={styles.topBar} pointerEvents="box-none">
        <View style={styles.searchBar}>
          <TouchableOpacity style={styles.searchField} onPress={() => setSearchVisible(true)} accessibilityLabel="Search places">
            <Ionicons name="search" size={16} color="#6B7280" style={{ marginRight: 8 }} />
            <Text style={styles.searchPlaceholder}>Search Places</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconPill} onPress={() => setFiltersVisible(true)} accessibilityLabel="Open filters">
            <Ionicons name="options" size={18} color="#111827" />
          </TouchableOpacity>
        </View>
        <View style={styles.rightButtons}>
          <TouchableOpacity style={styles.circleBtn} onPress={() => setFavoritesVisible(true)} accessibilityLabel="Open favorites">
            <Ionicons name="heart" size={18} color="#EF4444" />
            {!!favoriteItems.length && (
              <View style={styles.badge} accessibilityLabel={`${favoriteItems.length} favorites`}>
                <Text style={styles.badgeText}>{favoriteItems.length > 99 ? '99+' : favoriteItems.length}</Text>
              </View>
            )}
          </TouchableOpacity>
          <TouchableOpacity style={styles.circleBtn} onPress={handleRecenter} accessibilityLabel="Recenter map">
            <Ionicons name="locate" size={18} color="#111827" />
          </TouchableOpacity>
        </View>
      </View>

      {region && (
        <View style={styles.debugOverlay} pointerEvents="none">
          <Text style={styles.debugText}>
            {region.latitude.toFixed(5)}, {region.longitude.toFixed(5)} • z{getApproxZoom()}
          </Text>
        </View>
      )}

      <PlaceDetailsModal visible={modalVisible} place={selectedPlace} onClose={handleCloseModal} onAddToFavorites={handleAddToFavorites} />

      <FavoritesListModal
        visible={favoritesVisible}
        items={favoriteItems}
        onClose={() => setFavoritesVisible(false)}
        onSelect={(fav) => {
          setFavoritesVisible(false);
          const next: Region = { latitude: fav.latitude, longitude: fav.longitude, latitudeDelta: 0.01, longitudeDelta: 0.01 };
          setRegion(next);
          mapRef.current?.animateToRegion(next, 300);
          setSelectedPlace({
            id: fav.id,
            name: fav.name,
            latitude: fav.latitude,
            longitude: fav.longitude,
            rating: fav.rating,
            address: fav.address,
            category: '',
            description: '',
          } as Place);
          setModalVisible(true);
        }}
        onRemove={(id) => removeFavorite(id)}
      />

      <SearchModal
        visible={searchVisible}
        region={region ?? location}
        filters={filters}
        hasAppliedFilters={hasAppliedFilters}
        onClose={() => setSearchVisible(false)}
        onResolved={(p) => {
          setSearchVisible(false);
          const place: Place = {
            id: p.id || `${p.latitude},${p.longitude}`,
            name: p.name || 'Selected place',
            latitude: p.latitude,
            longitude: p.longitude,
            rating: p.rating ?? 0,
            address: p.address || '',
            category: p.category || '',
            description: p.description || '',
            type: p.type,
          } as Place;
          setSelectedPlace(place);
          setModalVisible(true);
          const next: Region = { latitude: p.latitude, longitude: p.longitude, latitudeDelta: 0.01, longitudeDelta: 0.01 } as Region;
          setRegion(next);
          mapRef.current?.animateToRegion(next, 300);
        }}
      />

      {/* If you want a dedicated search with suggestions, you can also show SearchModal instead of OpenLinkModal */}

      <FiltersModal
        visible={filtersVisible}
        initialFilters={filters}
        onClose={() => setFiltersVisible(false)}
        onApply={(next) => {
          setFiltersVisible(false);
          setFilters(next);
          setHasAppliedFilters(true);
          refreshNearby();
        }}
      />

      {/* No recommendations/search standalone modal in this compact design */}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { flex: 1 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f5f5f5' },
  loadingText: { marginTop: 10, fontSize: 16, color: '#666' },
  errorContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f5f5f5', padding: 20 },
  errorText: { fontSize: 16, color: '#ff6b6b', textAlign: 'center' },
  topBar: { position: 'absolute', top: 50, left: 10, right: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  searchBar: { flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: 'white', borderRadius: 16, paddingHorizontal: 8, paddingVertical: 8, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.15, shadowRadius: 2, elevation: 3 },
  searchField: { flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: '#F3F4F6', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 10 },
  searchPlaceholder: { color: '#6B7280', fontSize: 14, flex: 1 },
  iconPill: { marginLeft: 8, backgroundColor: '#E5E7EB', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12 },
  rightButtons: { flexDirection: 'row', alignItems: 'center', marginLeft: 8, gap: 8 },
  circleBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'white', alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.15, shadowRadius: 2, elevation: 3 },
  debugOverlay: { position: 'absolute', bottom: 20, left: 10, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.6)' },
  debugText: { color: 'white', fontSize: 12 },
  button: {
    backgroundColor: '#0066CC', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 25, marginBottom: 10,
    flexDirection: 'row', alignItems: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 3.84, elevation: 5,
  },
  buttonActive: { backgroundColor: '#004499' },
  buttonDisabled: { backgroundColor: '#93C5FD' },
  buttonIcon: { marginRight: 6 },
  buttonText: { color: 'white', fontSize: 14, fontWeight: 'bold' },
  badge: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 4,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: 'white', fontSize: 11, fontWeight: '700' },
  customMarker: {
    width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center', borderWidth: 3, borderColor: 'white',
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 3.84, elevation: 5,
  },
  filterNode: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: 'white',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 3,
  },
});


