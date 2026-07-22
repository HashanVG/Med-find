import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TextInput, FlatList, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { supabase } from '../../services/supabase';
import { useRouter } from 'expo-router';
import * as Location from 'expo-location';
import { calculateDistance, parsePostGISPoint } from '../../utils/location';
import { useAuthStore } from '../../store/useAuthStore';
import { Image } from 'expo-image';

const getAvatarUrl = (userData: any) => {
  if (!userData) return null;
  if (Array.isArray(userData)) return userData[0]?.avatar_url;
  return userData.avatar_url;
};

export default function PharmaciesScreen() {
  const [searchQuery, setSearchQuery] = useState('');
  const [pharmacies, setPharmacies] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const { user } = useAuthStore();
  const [favorites, setFavorites] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetchFavorites();
  }, [user]);

  const fetchFavorites = async () => {
    if (!user) return;
    const { data } = await supabase.from('favorite_pharmacies').select('pharmacy_id').eq('customer_id', user.id);
    if (data) {
      setFavorites(new Set(data.map(d => d.pharmacy_id)));
    }
  };

  const toggleFavorite = async (pharmacyId: string) => {
    if (!user) return;
    const isFav = favorites.has(pharmacyId);
    
    // Optimistic UI update
    const newFavs = new Set(favorites);
    if (isFav) newFavs.delete(pharmacyId);
    else newFavs.add(pharmacyId);
    setFavorites(newFavs);

    if (isFav) {
      await supabase.from('favorite_pharmacies').delete().match({ customer_id: user.id, pharmacy_id: pharmacyId });
    } else {
      await supabase.from('favorite_pharmacies').insert({ customer_id: user.id, pharmacy_id: pharmacyId });
    }
  };

  useEffect(() => {
    // Add a slight debounce to prevent too many queries while typing
    const delayDebounceFn = setTimeout(() => {
      fetchPharmacies();
    }, 500);
    return () => clearTimeout(delayDebounceFn);
  }, [searchQuery]);

  const fetchPharmacies = async () => {
    setLoading(true);
    try {
      let data: any[] = [];
      let error: any = null;

      if (searchQuery.trim().length > 0) {
        // Normal Search
        const res = await supabase
          .from('pharmacies')
          .select('*, users ( avatar_url )')
          .eq('is_approved', true)
          .ilike('name', `%${searchQuery}%`);
        data = res.data || [];
        error = res.error;
      } else {
        // Fetch Favorites
        if (!user) {
          setPharmacies([]);
          setLoading(false);
          return;
        }
        const res = await supabase
          .from('favorite_pharmacies')
          .select('pharmacies(*, users(avatar_url))')
          .eq('customer_id', user.id)
          .order('created_at', { ascending: false });
        
        data = (res.data || []).map(d => d.pharmacies).filter(Boolean);
        error = res.error;
      }

      if (error) throw error;

      // Show data immediately without distances
      setPharmacies(data);

      // Calculate distances in the background
      Location.requestForegroundPermissionsAsync().then(({ status }) => {
        if (status === 'granted') {
          Location.getCurrentPositionAsync({}).then((loc) => {
             const withDistance = data.map(p => {
               const coords = parsePostGISPoint(p.location);
               let dist = null;
               if (coords) {
                 dist = calculateDistance(loc.coords.latitude, loc.coords.longitude, coords.latitude, coords.longitude);
               }
               return { ...p, distance: dist };
             });
             withDistance.sort((a, b) => (a.distance || 999) - (b.distance || 999));
             setPharmacies(withDistance);
          }).catch(console.error);
        }
      }).catch(console.error);
      
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const renderItem = ({ item }: { item: any }) => (
    <TouchableOpacity 
      style={styles.card}
      onPress={() => router.push(`/(customer)/pharmacy/${item.id}`)}
    >
      <View style={styles.cardHeader}>
        {getAvatarUrl(item.users) ? (
          <Image source={{ uri: getAvatarUrl(item.users) }} style={styles.iconBox} contentFit="cover" />
        ) : (
          <View style={styles.iconBox}>
            <MaterialCommunityIcons name="storefront" size={48} color="#0066FF" />
          </View>
        )}
        <View style={{ flex: 1, marginLeft: 16 }}>
          <Text style={styles.name}>{item.name}</Text>
          <Text style={styles.address}>{item.address || 'Address not provided'}</Text>
          {item.distance !== undefined && item.distance !== null && (
            <Text style={styles.distance}>{item.distance.toFixed(1)} km away</Text>
          )}
        </View>
        <TouchableOpacity 
          style={{ padding: 8, marginRight: 4 }} 
          onPress={() => toggleFavorite(item.id)}
        >
          <Ionicons name={favorites.has(item.id) ? "heart" : "heart-outline"} size={24} color={favorites.has(item.id) ? "#EF4444" : "#9CA3AF"} />
        </TouchableOpacity>
        <Ionicons name="chevron-forward" size={20} color="#CBD5E1" />
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>{searchQuery.trim().length > 0 ? "Find a Pharmacy" : "Favorite Pharmacies"}</Text>
        <View style={styles.searchBar}>
          <Ionicons name="search" size={20} color="#9CA3AF" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by pharmacy name..."
            placeholderTextColor="#9CA3AF"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>
      </View>

      {loading && pharmacies.length === 0 ? (
        <ActivityIndicator size="large" color="#0066FF" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={pharmacies}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          ListEmptyComponent={() => (
            <View style={styles.emptyState}>
              <MaterialCommunityIcons name={searchQuery.trim().length > 0 ? "store-search-outline" : "heart-broken-outline"} size={48} color="#CBD5E1" />
              <Text style={styles.emptyText}>{searchQuery.trim().length > 0 ? "No pharmacies found." : "You haven't saved any favorite pharmacies yet."}</Text>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    padding: 20,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  title: { fontSize: 24, fontWeight: '800', color: '#0F172A', marginBottom: 16 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    paddingHorizontal: 16,
    height: 48,
  },
  searchInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 16,
    color: '#0F172A',
    outlineStyle: 'none' as any,
  },
  list: { padding: 16, paddingBottom: 100 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#64748B',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center' },
  iconBox: {
    width: 80,
    height: 80,
    borderRadius: 20,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  name: { fontSize: 20, fontWeight: '700', color: '#0F172A' },
  address: { fontSize: 14, color: '#64748B', marginTop: 4 },
  distance: { fontSize: 14, color: '#0066FF', fontWeight: '600', marginTop: 6 },
  emptyState: { alignItems: 'center', marginTop: 80 },
  emptyText: { marginTop: 16, fontSize: 15, color: '#94A3B8' },
});
