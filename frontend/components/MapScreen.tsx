import React, { useState, useEffect, useRef, useContext } from 'react';
import { StyleSheet, View, Text, Alert, ActivityIndicator, TouchableOpacity } from 'react-native';
import MapView, { Marker, Callout, PROVIDER_GOOGLE, LatLng, MapPressEvent, Region } from 'react-native-maps';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { apiService } from '../services/api';
import { FavoritesContext } from '../context/favorites-context';
import PlaceDetailsModal from './PlaceDetailsModal';
import FavoritesListModal from './FavoritesListModal';
import OpenLinkModal from './OpenLinkModal';
import type { Place } from '../types';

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
  const [openLinkVisible, setOpenLinkVisible] = useState(false);
  const fnbDisabled = true;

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

      const placesResponse = await apiService.getNearbyPlaces(lat, lng);
      console.log('Nearby places:', placesResponse);
      setNearbyPlaces((placesResponse.places || []) as Place[]);
    } catch (error: any) {
      console.log('API connection error:', error.message);
    }
  }

  function handleMapPress() {
    setSelectedPoi(null);
  }

  function handleMapLongPress(event: MapPressEvent) {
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
        ref={(r) => (mapRef.current = r)}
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
      </MapView>

      <View style={styles.controlsContainer} pointerEvents="box-none">
        {false && (
          <TouchableOpacity style={[styles.button, (showPlaces && styles.buttonActive), fnbDisabled && styles.buttonDisabled]} onPress={fnbDisabled ? undefined : togglePlaces} disabled={fnbDisabled}>
            <Ionicons name={showPlaces ? 'eye-off' : 'eye'} size={16} color="white" style={styles.buttonIcon} />
            <Text style={styles.buttonText}>{showPlaces ? 'Hide' : 'Show'} FnB</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity style={styles.button} onPress={handleRecenter}>
          <Ionicons name="locate" size={16} color="white" style={styles.buttonIcon} />
          <Text style={styles.buttonText}>Recenter</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.button} onPress={() => setFavoritesVisible(true)}>
          <Ionicons name="heart" size={16} color="white" style={styles.buttonIcon} />
          <Text style={styles.buttonText}>Favorites</Text>
          {!!favoriteItems.length && (
            <View style={styles.badge} accessibilityLabel={`${favoriteItems.length} favorites`}>
              <Text style={styles.badgeText}>{favoriteItems.length > 99 ? '99+' : favoriteItems.length}</Text>
            </View>
          )}
        </TouchableOpacity>

        <TouchableOpacity style={styles.button} onPress={() => setOpenLinkVisible(true)}>
          <Ionicons name="link" size={16} color="white" style={styles.buttonIcon} />
          <Text style={styles.buttonText}>Open Link</Text>
        </TouchableOpacity>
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

      <OpenLinkModal
        visible={openLinkVisible}
        onClose={() => setOpenLinkVisible(false)}
        onResolved={(p) => {
          setOpenLinkVisible(false);
          setSelectedPlace({
            id: p.id || `${p.latitude},${p.longitude}`,
            name: p.name || 'Selected place',
            latitude: p.latitude,
            longitude: p.longitude,
            rating: p.rating ?? 0,
            address: p.address || '',
            category: p.category || '',
            description: p.description || '',
          } as Place);
          setModalVisible(true);
          const next: Region = { latitude: p.latitude, longitude: p.longitude, latitudeDelta: 0.01, longitudeDelta: 0.01 } as Region;
          setRegion(next);
          mapRef.current?.animateToRegion(next, 300);
        }}
      />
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
  controlsContainer: { position: 'absolute', top: 50, right: 10, backgroundColor: 'transparent' },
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
});


