import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, View, Text, StyleSheet, TouchableOpacity, ScrollView, Linking, Alert, Animated, PanResponder, Pressable, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useWindowDimensions } from 'react-native';
import { FavoritesContext } from '../context/favorites-context';
import { SocialLinksContext } from '../context/social-links-context';
import type { Place } from '../types';

interface Props {
  visible: boolean;
  place: Place | null;
  onClose: () => void;
  onAddToFavorites: (place: Place) => void;
}

export default function PlaceDetailsModal({ visible, place, onClose, onAddToFavorites }: Props) {
  if (!place) return <Modal visible={visible} transparent onRequestClose={onClose}><View /> </Modal>;
  const { addFavorite, removeFavorite, isFavorite } = useContext(FavoritesContext);
  const { getLinksForPlace, addLink, removeLink } = useContext(SocialLinksContext);

  const { height: screenHeight } = useWindowDimensions();
  const HALF_HEIGHT = Math.round(screenHeight * 0.45);
  const FULL_HEIGHT = Math.round(screenHeight * 0.88);
  const [isExpanded, setIsExpanded] = useState(false);
  const targetHeight = isExpanded ? FULL_HEIGHT : HALF_HEIGHT;

  const translateY = useRef(new Animated.Value(screenHeight)).current;

  useEffect(() => {
    if (visible) {
      Animated.spring(translateY, { toValue: screenHeight - HALF_HEIGHT, useNativeDriver: true, friction: 8, tension: 60 }).start();
      setIsExpanded(false);
    } else {
      Animated.spring(translateY, { toValue: screenHeight, useNativeDriver: true }).start();
    }
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    Animated.spring(translateY, { toValue: screenHeight - targetHeight, useNativeDriver: true, friction: 8, tension: 60 }).start();
  }, [isExpanded]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6,
        onPanResponderMove: (_, g) => {
          const base = screenHeight - targetHeight;
          const next = Math.max(0, base + g.dy);
          translateY.setValue(next);
        },
        onPanResponderRelease: (_, g) => {
          const base = screenHeight - targetHeight;
          const current = base + g.dy;
          const midpoint = screenHeight - (HALF_HEIGHT + FULL_HEIGHT) / 2;
          const shouldExpand = current < midpoint || g.vy < -0.5;
          const nextHeight = shouldExpand ? FULL_HEIGHT : HALF_HEIGHT;
          setIsExpanded(shouldExpand);
          Animated.spring(translateY, { toValue: screenHeight - nextHeight, useNativeDriver: true }).start();
        },
      }),
    [HALF_HEIGHT, FULL_HEIGHT, screenHeight, targetHeight]
  );

  const handleCallPress = () => { if (place?.phone) Linking.openURL(`tel:${place.phone}`); };
  const handleDirectionsPress = () => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${place.latitude},${place.longitude}`);
  const handleAddToFavorites = () => {
    if (!place) return;
    if (isFavorite(place.id)) {
      removeFavorite(place.id);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      Alert.alert('Removed', `${place.name} removed from favorites`);
      return;
    }
    addFavorite({ id: place.id || `${place.latitude},${place.longitude}`, name: place.name, latitude: place.latitude, longitude: place.longitude, address: place.address || '', rating: place.rating || 0 });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    Alert.alert('Saved', `${place.name} added to favorites!`);
  };

  const renderStars = (rating = 0) => {
    const stars = [] as React.ReactNode[];
    const full = Math.floor(rating);
    const half = rating % 1 !== 0;
    for (let i = 0; i < full; i++) stars.push(<Ionicons key={i} name="star" size={16} color="#FFD700" />);
    if (half) stars.push(<Ionicons key="half" name="star-half" size={16} color="#FFD700" />);
    for (let i = 0; i < 5 - Math.ceil(rating); i++) stars.push(<Ionicons key={`e-${i}`} name="star-outline" size={16} color="#FFD700" />);
    return stars;
  };

  const renderPriceLevel = (level = 0) => Array.from({ length: 4 }).map((_, i) => (
    <Text key={i} style={[styles.priceSymbol, { color: i < level ? '#4CAF50' : '#E0E0E0' } ]}>$</Text>
  ));

  const [socialUrl, setSocialUrl] = useState('');
  const socialLinks = getLinksForPlace(place.id);

  function handleAddSocial() {
    if (!socialUrl.trim()) return;
    addLink({ placeId: place.id, url: socialUrl.trim() });
    setSocialUrl('');
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <Animated.View style={[styles.sheet, { height: FULL_HEIGHT, transform: [{ translateY }] }]} {...panResponder.panHandlers}>
        <View style={styles.grabberContainer}><View style={styles.grabber} /></View>
        <View style={styles.headerRow}>
          <Text style={styles.headerTitle}>{place.name}</Text>
          <TouchableOpacity onPress={handleAddToFavorites} style={styles.favoriteButton} accessibilityLabel="Toggle favorite">
            <Ionicons name={isFavorite(place.id) ? 'heart' : 'heart-outline'} size={24} color={isFavorite(place.id) ? '#FF3B30' : '#FF6B6B'} />
          </TouchableOpacity>
        </View>

        <View style={styles.summaryRow} accessibilityRole="summary">
          <View style={styles.starsContainer}>{renderStars(place.rating)}</View>
          <Text style={styles.ratingText}>{place.rating} ({place.totalRatings})</Text>
          {place.priceLevel != null && <View style={styles.priceInline}>{renderPriceLevel(place.priceLevel)}</View>}
        </View>
        {place.address ? <Text style={styles.addressInline}>{place.address}</Text> : null}
        <View style={styles.statusContainer}>
          <Ionicons name={place.isOpen ? 'time' : 'time-outline'} size={16} color={place.isOpen ? '#4CAF50' : '#F44336'} />
          <Text style={[styles.statusText, { color: place.isOpen ? '#4CAF50' : '#F44336' }]}>{place.hours}</Text>
        </View>

        <TouchableOpacity onPress={() => setIsExpanded((v) => !v)} style={styles.expandButton}>
          <Ionicons name={isExpanded ? 'chevron-down' : 'chevron-up'} size={20} color="#666" />
          <Text style={styles.expandText}>{isExpanded ? 'Show less' : 'Show full details'}</Text>
        </TouchableOpacity>

        <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
          {place.description ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Description</Text>
              <Text style={styles.description}>{place.description}</Text>
            </View>
          ) : null}

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Actions</Text>
            <View style={styles.actionButtons}>
              <TouchableOpacity style={[styles.actionButton, styles.callButton]} onPress={handleCallPress} disabled={!place.phone}>
                <Ionicons name="call" size={20} color="white" />
                <Text style={styles.buttonText}>Call</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.actionButton, styles.directionsButton]} onPress={handleDirectionsPress}>
                <Ionicons name="navigate" size={20} color="white" />
                <Text style={styles.buttonText}>Directions</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Social Content</Text>
            {socialLinks.length ? (
              <View style={{ gap: 10 }}>
                {socialLinks.map(link => (
                  <View key={link.id} style={styles.socialRow}>
                    <View style={styles.socialIconBubble}>
                      <Ionicons
                        name={
                          link.platform === 'instagram' ? 'logo-instagram' :
                          link.platform === 'tiktok' ? 'logo-tiktok' :
                          link.platform === 'youtube' ? 'logo-youtube' :
                          link.platform === 'twitter' ? 'logo-twitter' :
                          link.platform === 'facebook' ? 'logo-facebook' : 'link'
                        }
                        size={18}
                        color="#fff"
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.socialUrl} numberOfLines={1}>{link.url}</Text>
                      <Text style={styles.socialMeta}>{new Date(link.addedAt).toLocaleDateString()}</Text>
                    </View>
                    <TouchableOpacity style={[styles.smallIconBtn, { backgroundColor: '#2563EB' }]} onPress={() => Linking.openURL(link.url)}>
                      <Ionicons name="open" size={16} color="#fff" />
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.smallIconBtn, { backgroundColor: '#EF4444' }]} onPress={() => removeLink(link.id)}>
                      <Ionicons name="trash" size={16} color="#fff" />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.emptySocial}>No social links yet</Text>
            )}

            <View style={styles.addSocialRow}>
              <Ionicons name="link-outline" size={18} color="#666" />
              <TextInput
                style={styles.socialInput}
                placeholder="Paste Instagram/TikTok/YouTube/Twitter/Facebook URL"
                value={socialUrl}
                onChangeText={setSocialUrl}
                keyboardType="url"
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity style={styles.addBtn} onPress={handleAddSocial}>
                <Text style={styles.addBtnText}>Add</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.25)' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: 'white', borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' },
  grabberContainer: { alignItems: 'center', paddingTop: 8 },
  grabber: { width: 40, height: 5, borderRadius: 3, backgroundColor: '#E0E0E0' },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  headerTitle: { fontSize: 18, fontWeight: '600', color: '#333', flex: 1, paddingRight: 12 },
  favoriteButton: { padding: 6 },
  summaryRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 10 },
  priceInline: { flexDirection: 'row' },
  addressInline: { paddingHorizontal: 16, color: '#666', marginTop: 4 },
  content: { flex: 1, padding: 16 },
  starsContainer: { flexDirection: 'row', marginRight: 8 },
  ratingText: { fontSize: 14, color: '#666' },
  statusContainer: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  statusText: { fontSize: 14, marginLeft: 6, fontWeight: '500' },
  section: { marginBottom: 20 },
  sectionTitle: { fontSize: 18, fontWeight: '600', color: '#333', marginBottom: 8 },
  description: { fontSize: 14, color: '#666', lineHeight: 20 },
  actionButtons: { flexDirection: 'row', gap: 12, marginTop: 20, marginBottom: 30 },
  actionButton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 12, borderRadius: 8, gap: 8 },
  callButton: { backgroundColor: '#4CAF50' },
  directionsButton: { backgroundColor: '#2196F3' },
  buttonText: { color: 'white', fontSize: 16, fontWeight: '600' },
  expandButton: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 8 },
  expandText: { color: '#666', fontSize: 14, fontWeight: '500' },
  socialRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  socialIconBubble: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#111827', alignItems: 'center', justifyContent: 'center' },
  socialUrl: { fontSize: 13, color: '#111' },
  socialMeta: { fontSize: 11, color: '#6B7280' },
  emptySocial: { color: '#6B7280' },
  addSocialRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  socialInput: { flex: 1, borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14 },
  addBtn: { backgroundColor: '#10B981', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  addBtnText: { color: '#fff', fontWeight: '700' },
  smallIconBtn: { padding: 8, borderRadius: 8 },
});


