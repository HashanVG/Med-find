import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TextInput, useWindowDimensions, TouchableOpacity, ActivityIndicator, ScrollView, Platform, Keyboard } from 'react-native';
import { MaterialCommunityIcons, Ionicons } from '@expo/vector-icons';
import { supabase } from '@backend/supabase';
import { useCustomerArea } from '../hooks/useCustomerArea';
import { useNearbyPharmacies } from '../hooks/useNearbyPharmacies';
import { useAuthStore } from '../store/useAuthStore';
import { useReminders } from './Reminders';
import { useCustomerTabSpace } from '../hooks/useCustomerTabSpace';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import DeliveryHistory from './DeliveryHistory';
import { MessageBadge } from './Messaging';

type Place = { place_id: number; lat: string; lon: string; display_name: string };

// Web content should be visible immediately, even when the tab opens in the background.
const sectionEntrance = (delay: number) =>
  Platform.OS === 'web' ? undefined : FadeInDown.delay(delay).springify();

export default function CustomerHome() {
  const { user } = useAuthStore();
  const openReminders = useReminders();
  const paddingBottom = useCustomerTabSpace();
  const router = useRouter();
  const page = useRef<ScrollView>(null);
  const nearbyY = useRef(0);
  const cardWidth = Math.min(320, useWindowDimensions().width * 0.8);
  const [profile, setProfile] = useState<{full_name?: string, avatar_url?: string} | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [visibleMatches, setVisibleMatches] = useState(5);
  const { area, locating, locationError, selectArea, locate } = useCustomerArea();
  const { nearby, matches, loadingNearby, loadingSearch, searchFailed, failed, retry } =
    useNearbyPharmacies(area, searchQuery.trim());

  const [showPlacesSearch, setShowPlacesSearch] = useState(false);
  const [placesQuery, setPlacesQuery] = useState('');
  const [placesResults, setPlacesResults] = useState<Place[]>([]);
  const [isSearchingPlaces, setIsSearchingPlaces] = useState(false);
  const [placesMessage, setPlacesMessage] = useState('');
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  const changeQuery = (value: string) => {
    request.current?.abort();
    setPlacesQuery(value);
    setPlacesResults([]);
    setPlacesMessage('');
    setIsSearchingPlaces(false);
  };

  const closeSearch = () => {
    changeQuery('');
    setShowPlacesSearch(false);
    Keyboard.dismiss();
  };

  const searchPlaces = async () => {
    const query = placesQuery.trim();
    if (!query || isSearchingPlaces) return;
    Keyboard.dismiss();
    const controller = new AbortController();
    request.current = controller;
    setIsSearchingPlaces(true);
    setPlacesMessage('');
    setPlacesResults([]);
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5&countrycodes=lk`, {
        signal: controller.signal,
        headers: Platform.OS === 'web' ? undefined : { 'User-Agent': 'MediFinder/1.0 (Med-find)' },
      });
      if (!res.ok) throw new Error('Area lookup failed');
      const data: Place[] = await res.json();
      if (controller.signal.aborted) return;
      const results = data.filter(p => p.display_name && p.lat && p.lon &&
        Math.abs(Number(p.lat)) <= 90 && Math.abs(Number(p.lon)) <= 180);
      setPlacesResults(results);
      if (!results.length) setPlacesMessage('No matches in Sri Lanka. Try another town or address.');
    } catch {
      if (!controller.signal.aborted) setPlacesMessage('Could not search for areas. Please try again.');
    } finally {
      if (!controller.signal.aborted) setIsSearchingPlaces(false);
    }
  };

  const selectPlace = (place: Place) => {
    selectArea({ latitude: Number(place.lat), longitude: Number(place.lon), name: place.display_name.split(',')[0] });
    closeSearch();
  };

  useEffect(() => {
    if (user) {
      supabase.from('users').select('full_name, avatar_url').eq('id', user.id).single()
        .then(({ data }) => setProfile(data));
    }
  }, [user]);

  const getFirstName = (name?: string) => name ? name.split(' ')[0] : 'User';

  return (
    <ScrollView ref={page} style={styles.container} contentContainerStyle={{ paddingBottom }} keyboardShouldPersistTaps="handled">
      {/* Header Section */}
      <Animated.View entering={sectionEntrance(100)} style={styles.header}>
        <View style={styles.greetingRow}>
          <View>
            <Text style={styles.greetingSub}>
              Good {new Date().getHours() < 12 ? 'Morning' : new Date().getHours() < 17 ? 'Afternoon' : 'Evening'},
            </Text>
            <Text style={styles.greetingName}>{getFirstName(profile?.full_name)}</Text>
          </View>
          <TouchableOpacity onPress={() => router.push('/(customer)/profile')}>
            {profile?.avatar_url ? (
              <Image source={{ uri: profile.avatar_url }} style={styles.avatar} contentFit="cover" />
            ) : (
              <View style={styles.avatarPlaceholder}>
                <Text style={styles.avatarText}>{getFirstName(profile?.full_name).charAt(0)}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        <View style={[styles.searchBox, searchFocused && styles.searchFocused]}>
          <Ionicons name="search" size={20} color={searchFocused ? '#0066FF' : '#64748B'} />
          <TextInput
            style={styles.searchInput}
            nativeID="customer-medicine-search"
            accessibilityLabel="Search medicines"
            autoCorrect={false}
            autoCapitalize="none"
            underlineColorAndroid="transparent"
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            placeholder="Search medicines..."
            placeholderTextColor="#9CA3AF"
            value={searchQuery}
            onChangeText={value => {
              setSearchQuery(value);
              setVisibleMatches(5);
            }}
            returnKeyType="search"
          />
          {!!searchQuery && (
            <TouchableOpacity accessibilityLabel="Clear medicine search" hitSlop={10} onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={20} color="#64748B" />
            </TouchableOpacity>
          )}
        </View>

        {/* Inline Search Results */}
        {searchQuery.trim().length > 0 && (
          <View style={styles.searchResultsContainer}>
            <Text style={styles.searchResultsHeader}>
              {area && matches[0]?.pharmacy.distance != null ? `Nearest first · ${area.name}` : 'Medicine suggestions'}
            </Text>
            {loadingSearch || (locating && !area) ? (
               <ActivityIndicator size="small" color="#0066FF" style={{ marginVertical: 12 }} />
            ) : searchFailed ? (
              <Text style={styles.notice}>Could not load search results. Please try again.</Text>
            ) : matches.length > 0 ? (
              matches.slice(0, visibleMatches).map(({ pharmacy: pharm, item }) => (
                <TouchableOpacity
                  key={item.id}
                  style={styles.searchResultItem}
                  onPress={() => router.push(`/(customer)/pharmacy/${pharm.id}`)}
                >
                  <View style={styles.resultHeading}>
                    <Text style={styles.searchResultName}>{item.name}</Text>
                    {pharm.distance !== null && (
                      <View style={styles.distanceBadge}>
                        <Ionicons name="navigate" size={12} color="#0066FF" />
                        <Text style={styles.distanceText}>{pharm.distance.toFixed(1)} km</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.pharmacyName}>{pharm.name}</Text>
                  {!!pharm.address && <Text style={styles.searchResultAddress}>{pharm.address}</Text>}
                  <Text style={styles.searchResultPrice}>Rs. {item.price} · Qty: {item.stock}</Text>
                  {pharm.distance === null && (
                    <Text style={styles.searchResultAddress}>
                      {locating ? 'Finding your location…' : area ? 'Distance unavailable' : 'Choose an area to see distance'}
                    </Text>
                  )}
                </TouchableOpacity>
              ))
            ) : (
              <Text style={{ textAlign: 'center', color: '#6B7280', marginVertical: 12 }}>
                No pharmacies found with this medicine.
              </Text>
            )}
            {matches.length > visibleMatches && (
              <TouchableOpacity onPress={() => setVisibleMatches(n => n + 5)} style={{ paddingTop: 12 }}>
                <Text style={styles.changeLocationText}>Show more results</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </Animated.View>

      {/* Quick Actions */}
      <Animated.View entering={sectionEntrance(200)} style={styles.quickActionsContainer}>
        <Text style={styles.sectionTitle}>Quick Actions</Text>
        <View style={styles.actionGrid}>
          <TouchableOpacity style={styles.actionCard} onPress={() => page.current?.scrollTo({ y: nearbyY.current, animated: true })}>
            <View style={[styles.iconBox, { backgroundColor: '#F0FDF4' }]}>
              <MaterialCommunityIcons name="map-marker-radius" size={24} color="#10B981" />
            </View>
            <Text style={styles.actionText}>Nearby</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionCard} onPress={() => router.push('/(customer)/messages')}>
            <View style={[styles.iconBox, { backgroundColor: '#FEF2F2' }]}>
              <MaterialCommunityIcons name="message-text-outline" size={24} color="#EF4444" />
              <MessageBadge />
            </View>
            <Text style={styles.actionText}>Messages</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionCard} onPress={() => openReminders()}>
            <View style={[styles.iconBox, { backgroundColor: '#FFF7ED' }]}>
              <MaterialCommunityIcons name="pill" size={24} color="#F97316" />
            </View>
            <Text style={styles.actionText}>Reminders</Text>
          </TouchableOpacity>
        </View>
      </Animated.View>

      <Animated.View entering={sectionEntrance(300)} style={styles.mapSection}
        onLayout={event => { nearbyY.current = event.nativeEvent.layout.y; }}>
        <View style={styles.mapHeaderRow}>
          <Text style={[styles.sectionTitle, { marginBottom: 0, flexShrink: 1 }]}>Pharmacies Near You</Text>
          <TouchableOpacity hitSlop={8} onPress={() => showPlacesSearch ? closeSearch() : setShowPlacesSearch(true)}>
            <Text style={styles.changeLocationText}>{showPlacesSearch ? 'Close' : 'Change Area'}</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.areaRow}>
          {locating ? <ActivityIndicator size="small" color="#0066FF" /> :
            <Ionicons name="location-outline" size={17} color="#0066FF" />}
          <Text style={styles.areaText} numberOfLines={1}>
            {locating ? 'Finding your location…' : area?.name ?? 'Choose an area'}
          </Text>
        </View>
        {!!locationError && !locating && <Text style={styles.notice}>{locationError}</Text>}
        {(showPlacesSearch || !!locationError) && !locating && (
          <TouchableOpacity style={styles.locateButton} onPress={() => { closeSearch(); locate(); }}>
            <Ionicons name="locate" size={18} color="#0066FF" />
            <Text style={styles.changeLocationText}>Use current location</Text>
          </TouchableOpacity>
        )}
        {showPlacesSearch && (
          <View style={{ marginBottom: 16 }}>
            <View nativeID="customer-area-search-row" style={styles.placesSearchRow}>
              <TextInput
                nativeID="customer-area-search"
                underlineColorAndroid="transparent"
                style={styles.placesInput}
                placeholder="Search town or address"
                placeholderTextColor="#64748B"
                value={placesQuery}
                onChangeText={changeQuery}
                returnKeyType="search"
                onSubmitEditing={searchPlaces}
              />
              <TouchableOpacity accessibilityLabel="Search area" disabled={isSearchingPlaces || !placesQuery.trim()}
                onPress={searchPlaces} style={styles.placesSearchBtn}>
                {isSearchingPlaces ? <ActivityIndicator size="small" color="#0066FF" /> :
                  <Ionicons name="search" size={20} color="#0066FF" />}
              </TouchableOpacity>
            </View>
            {!!placesMessage && <Text style={styles.notice}>{placesMessage}</Text>}
            {placesResults.length > 0 && (
              <View style={styles.placesResultsList}>
                {placesResults.map(place => (
                  <TouchableOpacity key={place.place_id} style={styles.placeResultItem} onPress={() => selectPlace(place)}>
                    <Ionicons name="location-outline" size={20} color="#6B7280" style={{ marginRight: 8 }} />
                    <Text style={{ flex: 1, color: '#374151', fontSize: 14 }}>{place.display_name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        )}

        {failed ? (
          <TouchableOpacity onPress={retry}>
            <Text style={styles.notice}>Could not load pharmacies. Tap to retry.</Text>
          </TouchableOpacity>
        ) : !area || locating ? null : loadingNearby ? (
          <ActivityIndicator color="#0066FF" />
        ) : (
          <ScrollView
            key={area.name}
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={cardWidth + 16}
            decelerationRate="fast"
            contentContainerStyle={{ paddingRight: 24, paddingBottom: 16 }}
          >
            {nearby.map(pharm => {
               const avatarUrl = pharm.users?.avatar_url;
               return (
                 <TouchableOpacity
                   key={pharm.id}
                   style={[styles.carouselCard, { width: cardWidth }]}
                   onPress={() => router.push(`/(customer)/pharmacy/${pharm.id}`)}
                 >
                   {avatarUrl ? (
                     <Image source={{ uri: avatarUrl }} style={styles.carouselImage} contentFit="cover" />
                   ) : (
                     <View style={[styles.carouselImage, { backgroundColor: '#EFF6FF', justifyContent: 'center', alignItems: 'center' }]}>
                       <MaterialCommunityIcons name="storefront" size={48} color="#3B82F6" />
                     </View>
                   )}
                   <View style={styles.carouselInfo}>
                     <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                       <View style={{ flex: 1, paddingRight: 8 }}>
                         <Text style={styles.carouselTitle} numberOfLines={1}>{pharm.name}</Text>
                         <Text style={styles.carouselAddress} numberOfLines={1}>{pharm.address}</Text>
                       </View>
                       <View style={styles.distanceBadge}>
                         <Ionicons name="navigate" size={14} color="#0066FF" />
                         <Text style={styles.distanceText}>{pharm.distance.toFixed(1)} km</Text>
                       </View>
                     </View>
                   </View>
                 </TouchableOpacity>
               );
            })}

            {nearby.length === 0 && (
               <View style={[styles.carouselCard, { width: cardWidth, justifyContent: 'center', alignItems: 'center', padding: 24 }]}>
                 <MaterialCommunityIcons name="store-off-outline" size={48} color="#D1D5DB" />
                 <Text style={{ color: '#6B7280', marginTop: 12, fontWeight: '500' }}>No pharmacies found in this area.</Text>
               </View>
            )}
          </ScrollView>
        )}
      </Animated.View>

      {/* Recent Activity */}
      <Animated.View entering={sectionEntrance(400)} style={styles.recentSection}>
        <Text style={styles.sectionTitle}>Recent Orders</Text>
        <DeliveryHistory compact />
      </Animated.View>

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  header: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 24,
    paddingTop: 48,
    paddingBottom: 24,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 4,
  },
  greetingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  greetingSub: {
    fontSize: 14,
    color: '#6B7280',
    fontWeight: '500',
  },
  greetingName: {
    fontSize: 24,
    fontWeight: '800',
    color: '#111827',
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  avatarPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#0066FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    color: '#FFF',
    fontSize: 20,
    fontWeight: '700',
  },
  searchBox: {
    borderWidth: 1,
    borderColor: 'transparent',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    borderRadius: 16,
    paddingHorizontal: 16,
    height: 54,
  },
  searchFocused: { borderColor: '#609EFF', backgroundColor: '#F7FAFF' },
  searchInput: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    padding: 0,
    minWidth: 0,
    height: '100%',
    marginRight: 8,
    flex: 1,
    marginLeft: 12,
    fontSize: 16,
    color: '#111827',
  },
  searchResultsContainer: {
    marginTop: 12,
    backgroundColor: '#F9FAFB',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#F3F4F6',
  },
  searchResultsHeader: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  searchResultItem: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  resultHeading: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  searchResultName: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
  },
  searchResultAddress: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  pharmacyName: { marginTop: 4, fontSize: 14, fontWeight: '600', color: '#334155' },
  searchResultPrice: {
    fontSize: 13,
    fontWeight: '600',
    color: '#047857',
    marginTop: 6,
  },
  quickActionsContainer: {
    paddingHorizontal: 24,
    paddingTop: 24,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 16,
  },
  actionGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  actionCard: {
    backgroundColor: '#FFFFFF',
    flex: 1,
    borderRadius: 20,
    paddingVertical: 16,
    paddingHorizontal: 4,
    marginBottom: 16,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 2,
  },
  iconBox: {
    width: 48,
    height: 48,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  actionText: {
    fontSize: 13,
    textAlign: 'center',
    fontWeight: '600',
    color: '#374151',
  },
  mapSection: {
    paddingHorizontal: 24,
    marginTop: 8,
  },
  mapHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  areaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 },
  areaText: { fontSize: 14, color: '#475569', flexShrink: 1 },
  notice: { color: '#475569', marginVertical: 8, lineHeight: 20 },
  locateButton: { flexDirection: 'row', gap: 6, alignItems: 'center', paddingVertical: 12 },
  changeLocationText: {
    fontSize: 14,
    color: '#0066FF',
    fontWeight: '600',
  },
  distanceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 4,
  },
  distanceText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0066FF',
  },
  carouselCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    marginRight: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 5,
    borderWidth: 1,
    borderColor: '#F3F4F6',
  },
  carouselImage: {
    width: '100%',
    height: 140,
    backgroundColor: '#F3F4F6',
  },
  carouselInfo: {
    padding: 16,
  },
  carouselTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#111827',
  },
  carouselAddress: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 4,
  },
  placesSearchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingLeft: 12,
  },
  placesInput: {
    flex: 1,
    height: 48,
    fontSize: 15,
    color: '#111827',
  },
  placesSearchBtn: {
    padding: 12,
  },
  placesResultsList: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    overflow: 'hidden',
  },
  placeResultItem: {
    flexDirection: 'row',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
    alignItems: 'center',
  },
  recentSection: {
    paddingHorizontal: 24,
    marginTop: 24,
  },
  emptyStateCard: {
    backgroundColor: '#FFF',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#F3F4F6',
    borderStyle: 'dashed',
  },
  emptyStateTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#374151',
    marginTop: 12,
  },
  emptyStateText: {
    fontSize: 14,
    color: '#9CA3AF',
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 16,
  },
  emptyStateBtn: {
    backgroundColor: '#EFF6FF',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 20,
  },
  emptyStateBtnText: {
    color: '#0066FF',
    fontWeight: '600',
    fontSize: 14,
  }
});
