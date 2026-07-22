"use no memo";
import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TextInput, Dimensions, TouchableOpacity, ActivityIndicator, ScrollView, Platform } from 'react-native';
import MapView, { Marker, Callout } from 'react-native-maps';
import * as Location from 'expo-location';
import { MaterialCommunityIcons, Ionicons } from '@expo/vector-icons';
import { supabase } from '../services/supabase';
import { parsePostGISPoint, calculateDistance } from '../utils/location';
import { useAuthStore } from '../store/useAuthStore';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';

export default function CustomerHome() {
  const { user } = useAuthStore();
  const router = useRouter();
  
  const [profile, setProfile] = useState<{full_name?: string, avatar_url?: string} | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [location, setLocation] = useState<Location.LocationObject | null>(null);
  const [selectedLocation, setSelectedLocation] = useState<{latitude: number, longitude: number, name: string} | null>(null);
  const [showPlacesSearch, setShowPlacesSearch] = useState(false);
  const [pharmacies, setPharmacies] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // Free Places Search State
  const [placesQuery, setPlacesQuery] = useState('');
  const [placesResults, setPlacesResults] = useState<any[]>([]);
  const [isSearchingPlaces, setIsSearchingPlaces] = useState(false);

  const searchPlaces = async () => {
    if (!placesQuery.trim()) return;
    setIsSearchingPlaces(true);
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(placesQuery)}&limit=5&countrycodes=lk`);
      const data = await res.json();
      setPlacesResults(data);
    } catch(e) {
      console.error(e);
    } finally {
      setIsSearchingPlaces(false);
    }
  };

  const selectPlace = (place: any) => {
    const lat = parseFloat(place.lat);
    const lon = parseFloat(place.lon);
    setSelectedLocation({
      latitude: lat,
      longitude: lon,
      name: place.display_name.split(',')[0]
    });
    setShowPlacesSearch(false);
    setPlacesQuery('');
    setPlacesResults([]);
    
    if (!searchQuery) fetchNearbyPharmacies(lat, lon);
    else handleSearch();
  };

  useEffect(() => {
    if (user) {
      supabase.from('users').select('full_name, avatar_url').eq('id', user.id).single()
        .then(({ data }) => setProfile(data));
    }
  }, [user]);

  useEffect(() => {
    (async () => {
      let { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        console.log('Permission to access location was denied');
        return;
      }

      let loc = await Location.getCurrentPositionAsync({});
      setLocation(loc);
      setSelectedLocation({
        latitude: loc.coords.latitude,
        longitude: loc.coords.longitude,
        name: 'Current Location'
      });
      
      // Auto fetch nearby pharmacies (without search query)
      fetchNearbyPharmacies(loc.coords.latitude, loc.coords.longitude);
    })();
  }, []);
  
  const fetchNearbyPharmacies = async (lat: number, lon: number) => {
    try {
      const { data: allPharmacies } = await supabase.from('pharmacies').select('id, name, address, location, users(avatar_url)').eq('is_approved', true);
      if (allPharmacies) {
        const pharms = allPharmacies.map(pharm => {
          let coords = { latitude: lat, longitude: lon };
          if (pharm.location) {
            const parsed = parsePostGISPoint(pharm.location);
            if (parsed) coords = parsed;
          }
          const dist = calculateDistance(lat, lon, coords.latitude, coords.longitude);
          return { ...pharm, coords, distance: dist, items: [] };
        }).sort((a, b) => a.distance - b.distance).slice(0, 3); // top 3 nearby
        setPharmacies(pharms);
      }
    } catch (e) {
      console.log(e);
    }
  }

  const handleSearch = async () => {
    if (!searchQuery) {
      const refLat = selectedLocation?.latitude || location?.coords.latitude || 6.9271;
      const refLon = selectedLocation?.longitude || location?.coords.longitude || 79.8612;
      fetchNearbyPharmacies(refLat, refLon);
      return;
    }
    
    setLoading(true);
    try {
      const { data: invData } = await supabase
        .from('inventory')
        .select(`
          name, stock, price,
          pharmacies ( id, name, address, location, is_approved, users(avatar_url) )
        `)
        .ilike('name', `%${searchQuery}%`)
        .gt('stock', 0);

      const groupedPharmacies: Record<string, any> = {};
      const refLat = selectedLocation?.latitude || location?.coords.latitude || 6.9271;
      const refLon = selectedLocation?.longitude || location?.coords.longitude || 79.8612;

      if (invData) {
        invData.forEach(item => {
          const pharm = item.pharmacies as any;
          if (!pharm || !pharm.is_approved) return;
          
          if (!groupedPharmacies[pharm.id]) {
            let coords = { latitude: 6.9271, longitude: 79.8612 };
            if (pharm.location) {
              const parsed = parsePostGISPoint(pharm.location);
              if (parsed) coords = parsed;
            }
            const dist = calculateDistance(refLat, refLon, coords.latitude, coords.longitude);

            groupedPharmacies[pharm.id] = {
              ...pharm,
              coords,
              distance: dist,
              items: []
            };
          }
          groupedPharmacies[pharm.id].items.push({
            name: item.name,
            qty: item.stock,
            price: item.price
          });
        });
      }
      
      const sortedPharmacies = Object.values(groupedPharmacies)
        .sort((a, b) => a.distance - b.distance)
        .slice(0, 3); // top 3
      setPharmacies(sortedPharmacies);
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const delayDebounceFn = setTimeout(() => {
      if (searchQuery) {
        handleSearch();
      } else {
        const refLat = selectedLocation?.latitude || location?.coords.latitude || 6.9271;
        const refLon = selectedLocation?.longitude || location?.coords.longitude || 79.8612;
        fetchNearbyPharmacies(refLat, refLon);
      }
    }, 800);
    return () => clearTimeout(delayDebounceFn);
  }, [searchQuery]);

  const initialRegion = {
    latitude: selectedLocation?.latitude || location?.coords.latitude || 6.9271,
    longitude: selectedLocation?.longitude || location?.coords.longitude || 79.8612,
    latitudeDelta: 0.0922,
    longitudeDelta: 0.0421,
  };

  const getFirstName = (name?: string) => name ? name.split(' ')[0] : 'User';

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer} keyboardShouldPersistTaps="handled">
      {/* Header Section */}
      <Animated.View entering={FadeInDown.delay(100).springify()} style={styles.header}>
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

        <View style={styles.searchBox}>
          <Ionicons name="search" size={20} color="#9CA3AF" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search medicines..."
            placeholderTextColor="#9CA3AF"
            value={searchQuery}
            onChangeText={setSearchQuery}
            onSubmitEditing={handleSearch}
            returnKeyType="search"
          />
          {loading && <ActivityIndicator size="small" color="#0066FF" />}
        </View>

        {/* Inline Search Results */}
        {searchQuery.length > 0 && (
          <View style={styles.searchResultsContainer}>
            <Text style={styles.searchResultsHeader}>Search Results</Text>
            {loading ? (
               <ActivityIndicator size="small" color="#0066FF" style={{ marginVertical: 12 }} />
            ) : pharmacies.length > 0 ? (
              pharmacies.map(pharm => (
                <TouchableOpacity 
                  key={pharm.id} 
                  style={styles.searchResultItem}
                  onPress={() => router.push(`/(customer)/pharmacy/${pharm.id}`)}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.searchResultName}>{pharm.name}</Text>
                    <Text style={styles.searchResultAddress}>{pharm.address}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.searchResultDistance}>{pharm.distance.toFixed(1)} km</Text>
                    {pharm.items && pharm.items.map((it: any, idx: number) => (
                      <Text key={idx} style={styles.searchResultPrice}>
                        Rs. {it.price} (Qty: {it.qty})
                      </Text>
                    ))}
                  </View>
                </TouchableOpacity>
              ))
            ) : (
              <Text style={{ textAlign: 'center', color: '#6B7280', marginVertical: 12 }}>
                No pharmacies found with this medicine.
              </Text>
            )}
          </View>
        )}
      </Animated.View>

      {/* Quick Actions */}
      <Animated.View entering={FadeInDown.delay(200).springify()} style={styles.quickActionsContainer}>
        <Text style={styles.sectionTitle}>Quick Actions</Text>
        <View style={styles.actionGrid}>
          <TouchableOpacity style={styles.actionCard} onPress={() => router.push('/(customer)/requests')}>
            <View style={[styles.iconBox, { backgroundColor: '#EFF6FF' }]}>
              <MaterialCommunityIcons name="file-document-outline" size={24} color="#3B82F6" />
            </View>
            <Text style={styles.actionText}>Prescriptions</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionCard} onPress={() => { /* Focus Map */ }}>
            <View style={[styles.iconBox, { backgroundColor: '#F0FDF4' }]}>
              <MaterialCommunityIcons name="map-marker-radius" size={24} color="#10B981" />
            </View>
            <Text style={styles.actionText}>Nearby</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionCard} onPress={() => router.push('/(customer)/chat')}>
            <View style={[styles.iconBox, { backgroundColor: '#FEF2F2' }]}>
              <MaterialCommunityIcons name="message-text-outline" size={24} color="#EF4444" />
            </View>
            <Text style={styles.actionText}>Consultations</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionCard}>
            <View style={[styles.iconBox, { backgroundColor: '#FFF7ED' }]}>
              <MaterialCommunityIcons name="pill" size={24} color="#F97316" />
            </View>
            <Text style={styles.actionText}>Reminders</Text>
          </TouchableOpacity>
        </View>
      </Animated.View>

      {/* Map Section */}
      <Animated.View entering={FadeInDown.delay(300).springify()} style={styles.mapSection}>
        <View style={styles.mapHeaderRow}>
          <Text style={styles.sectionTitle}>Pharmacies Near You</Text>
          <TouchableOpacity onPress={() => setShowPlacesSearch(true)}>
            <Text style={styles.changeLocationText}>Change Area</Text>
          </TouchableOpacity>
        </View>
        
        {showPlacesSearch && (
          <View style={{ zIndex: 10, marginBottom: 16 }}>
            <View style={styles.placesSearchRow}>
              <TextInput 
                style={styles.placesInput}
                placeholder="Search location (e.g. Colombo)..."
                value={placesQuery}
                onChangeText={setPlacesQuery}
                onSubmitEditing={searchPlaces}
              />
              <TouchableOpacity onPress={searchPlaces} style={styles.placesSearchBtn}>
                 {isSearchingPlaces ? <ActivityIndicator size="small" color="#0066FF" /> : <Ionicons name="search" size={20} color="#0066FF" />}
              </TouchableOpacity>
              <TouchableOpacity onPress={() => {
                setShowPlacesSearch(false);
                setPlacesResults([]);
                setPlacesQuery('');
              }} style={styles.placesCloseBtn}>
                <MaterialCommunityIcons name="close" size={24} color="#EF4444" />
              </TouchableOpacity>
            </View>

            {placesResults.length > 0 && (
              <View style={styles.placesResultsList}>
                 {placesResults.map(place => (
                   <TouchableOpacity key={place.place_id} style={styles.placeResultItem} onPress={() => selectPlace(place)}>
                     <Ionicons name="location-outline" size={20} color="#6B7280" style={{ marginRight: 8, marginTop: 2 }} />
                     <Text style={{ flex: 1, color: '#374151', fontSize: 14 }}>{place.display_name}</Text>
                   </TouchableOpacity>
                 ))}
              </View>
            )}
          </View>
        )}

        {/* Swipeable Carousel */}
        <ScrollView 
          horizontal 
          showsHorizontalScrollIndicator={false}
          snapToInterval={Platform.OS === 'web' ? 336 : Dimensions.get('window').width * 0.8 + 16}
          decelerationRate="fast"
          contentContainerStyle={{ paddingRight: 24, paddingBottom: 16 }}
        >
          {pharmacies.map((pharm, index) => {
             const CARD_WIDTH = Platform.OS === 'web' ? 320 : Dimensions.get('window').width * 0.8;
             const avatarUrl = pharm.users?.avatar_url || pharm.pharmacies?.users?.avatar_url;
             return (
               <TouchableOpacity 
                 key={pharm.id} 
                 style={[styles.carouselCard, { width: CARD_WIDTH }]}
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
          
          {pharmacies.length === 0 && !loading && (
             <View style={[styles.carouselCard, { width: Platform.OS === 'web' ? 320 : Dimensions.get('window').width * 0.8, justifyContent: 'center', alignItems: 'center', padding: 24 }]}>
               <MaterialCommunityIcons name="store-off-outline" size={48} color="#D1D5DB" />
               <Text style={{ color: '#6B7280', marginTop: 12, fontWeight: '500' }}>No pharmacies found in this area.</Text>
             </View>
          )}
        </ScrollView>
      </Animated.View>

      {/* Recent Activity */}
      <Animated.View entering={FadeInDown.delay(400).springify()} style={styles.recentSection}>
        <Text style={styles.sectionTitle}>Recent Orders</Text>
        <View style={styles.emptyStateCard}>
          <Ionicons name="receipt-outline" size={32} color="#D1D5DB" />
          <Text style={styles.emptyStateTitle}>No recent orders</Text>
          <Text style={styles.emptyStateText}>When you request medicines, they will appear here.</Text>
          <TouchableOpacity style={styles.emptyStateBtn} onPress={() => router.push('/(customer)/requests')}>
            <Text style={styles.emptyStateBtnText}>Make a Request</Text>
          </TouchableOpacity>
        </View>
      </Animated.View>
      
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  contentContainer: {
    paddingBottom: 100,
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
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    borderRadius: 16,
    paddingHorizontal: 16,
    height: 54,
  },
  searchInput: {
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
    color: '#9CA3AF',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  searchResultItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  searchResultName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
  },
  searchResultAddress: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  searchResultDistance: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0066FF',
  },
  searchResultPrice: {
    fontSize: 13,
    fontWeight: '600',
    color: '#10B981',
    marginTop: 2,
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
    justifyContent: 'space-between',
    flexWrap: 'wrap',
  },
  actionCard: {
    backgroundColor: '#FFFFFF',
    width: '47%',
    borderRadius: 20,
    padding: 16,
    marginBottom: 16,
    alignItems: 'flex-start',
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
    fontSize: 14,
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
  changeLocationText: {
    fontSize: 14,
    color: '#0066FF',
    fontWeight: '600',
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
  webMapFallback: {
    flex: 1,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  webMapText: {
    color: '#6B7280',
    marginTop: 8,
    fontWeight: '500',
    textAlign: 'center',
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
  placesCloseBtn: {
    padding: 12,
    marginLeft: 4,
  },
  placesResultsList: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    position: 'absolute',
    top: 52,
    left: 0,
    right: 0,
    zIndex: 20,
    maxHeight: 200,
    overflow: 'hidden',
  },
  placeResultItem: {
    flexDirection: 'row',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
    alignItems: 'center',
  },
  nearbyListContainer: {
    marginTop: 16,
    gap: 12,
  },
  nearbyPharmacyCard: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#F3F4F6',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.02,
    shadowRadius: 8,
    elevation: 2,
  },
  nearbyPharmacyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  nearbyIconBox: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  nearbyPharmacyName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
  },
  nearbyPharmacyAddress: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 4,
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
  calloutContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    width: 200,
  },
  calloutTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111827',
  },
  calloutDistance: {
    fontSize: 12,
    color: '#0066FF',
    fontWeight: '600',
    marginTop: 2,
  },
  calloutAddress: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: '#E5E7EB',
    marginVertical: 8,
  },
  calloutItem: {
    fontSize: 12,
    color: '#374151',
    marginTop: 2,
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
