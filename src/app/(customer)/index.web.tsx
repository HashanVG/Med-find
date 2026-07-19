import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TextInput, Dimensions, TouchableOpacity } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { supabase } from '../../services/supabase';
import { GooglePlacesAutocomplete } from 'react-native-google-places-autocomplete';
import * as Location from 'expo-location';
import { parsePostGISPoint, calculateDistance } from '../../utils/location';

// This is a web-only fallback screen because react-native-maps requires 
// native iOS/Android SDKs and crashes the web bundler.
export default function CustomerHomeWeb() {
  const [searchQuery, setSearchQuery] = useState('');
  const [pharmacies, setPharmacies] = useState<any[]>([]);
  const [selectedLocation, setSelectedLocation] = useState<{latitude: number, longitude: number, name: string} | null>(null);
  const [showPlacesSearch, setShowPlacesSearch] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        let { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          console.log('Permission to access location was denied');
          return;
        }

        let location = await Location.getCurrentPositionAsync({});
        setSelectedLocation({
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
          name: 'Current Location'
        });
      } catch (e) {
        console.log(e);
      }
    })();
  }, []);

  const handleSearch = async () => {
    if (!searchQuery) {
      setPharmacies([]);
      return;
    }
    
    try {
      const { data: meds } = await supabase
        .from('medicines')
        .select('id')
        .ilike('name', `%${searchQuery}%`);
        
      if (!meds || meds.length === 0) {
        setPharmacies([]);
        return;
      }
      
      const medIds = meds.map(m => m.id);

      const { data: invData } = await supabase
        .from('inventory')
        .select(`
          quantity, price,
          pharmacies ( id, name, address ),
          medicines ( name )
        `)
        .in('medicine_id', medIds)
        .gt('quantity', 0);
        
      if (invData) {
        const groupedPharmacies: Record<string, any> = {};
        const refLat = selectedLocation?.latitude || 6.9271;
        const refLon = selectedLocation?.longitude || 79.8612;

        invData.forEach(item => {
          const pharm = item.pharmacies as any;
          if (!pharm) return;
          if (!groupedPharmacies[pharm.id]) {
            let coords = { latitude: 6.9271, longitude: 79.8612 };
            if (pharm.location) {
              const parsed = parsePostGISPoint(pharm.location);
              if (parsed) coords = parsed;
            }
            const dist = calculateDistance(refLat, refLon, coords.latitude, coords.longitude);
            groupedPharmacies[pharm.id] = { ...pharm, distance: dist, items: [] };
          }
          groupedPharmacies[pharm.id].items.push({
            name: (item.medicines as any).name,
            qty: item.quantity,
            price: item.price
          });
        });
        const sortedPharmacies = Object.values(groupedPharmacies).sort((a, b) => a.distance - b.distance);
        setPharmacies(sortedPharmacies);
      }
    } catch (error) {
      console.error(error);
    }
  };

  return (
    <View style={styles.container}>
      {showPlacesSearch ? (
        <View style={styles.placesContainer}>
          <GooglePlacesAutocomplete
            placeholder='Search for a location...'
            onPress={(data, details = null) => {
              if (details) {
                setSelectedLocation({
                  latitude: details.geometry.location.lat,
                  longitude: details.geometry.location.lng,
                  name: data.structured_formatting?.main_text || data.description
                });
                setShowPlacesSearch(false);
              }
            }}
            query={{
              key: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || '',
              language: 'en',
            }}
            fetchDetails={true}
            styles={{
              container: { flex: 1, padding: 4 },
              textInputContainer: { backgroundColor: '#FFF', borderRadius: 12, paddingHorizontal: 8 },
              textInput: { height: 42, color: '#2D3748', fontSize: 16, backgroundColor: 'transparent', outlineStyle: 'none' as any },
              listView: { backgroundColor: '#FFF', borderRadius: 8, marginTop: 4 }
            }}
          />
          <TouchableOpacity onPress={() => setShowPlacesSearch(false)} style={styles.closePlacesBtn}>
            <MaterialCommunityIcons name="close" size={24} color="#4A5568" />
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.topSection}>
          <View style={styles.locationHeader}>
            <MaterialCommunityIcons name="map-marker" size={20} color="#007BFF" />
            <Text style={styles.locationText} numberOfLines={1}>
              {selectedLocation ? selectedLocation.name : 'Locating...'}
            </Text>
            <TouchableOpacity onPress={() => setShowPlacesSearch(true)}>
              <Text style={styles.changeLocationText}>Change</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.searchContainer}>
            <MaterialCommunityIcons name="magnify" size={24} color="#A0AEC0" />
            <TextInput
              style={styles.searchInput}
              placeholder="Search for medicines..."
              placeholderTextColor="#A0AEC0"
              value={searchQuery}
              onChangeText={setSearchQuery}
              onSubmitEditing={handleSearch}
              returnKeyType="search"
            />
          </View>
        </View>
      )}

      <View style={styles.webFallbackContainer}>
        <Text style={styles.webFallbackTitle}>Interactive Map is Mobile Only</Text>
        <Text style={styles.webFallbackText}>
          The Google Maps integration runs natively on iOS and Android. 
          For the web preview, here are the search results in a list instead:
        </Text>
        
        {pharmacies.map(pharm => (
          <View key={pharm.id} style={styles.resultCard}>
            <Text style={styles.pharmName}>{pharm.name}</Text>
            <Text style={styles.pharmDistance}>{pharm.distance.toFixed(1)} km away</Text>
            <Text style={styles.pharmAddress}>{pharm.address}</Text>
            <View style={styles.divider} />
            {pharm.items.map((it: any, idx: number) => (
              <Text key={idx} style={styles.pharmItem}>
                • {it.name} - Qty: {it.qty} - Rs. {it.price}
              </Text>
            ))}
          </View>
        ))}
      </View>

      <TouchableOpacity style={styles.fab}>
        <MaterialCommunityIcons name="clipboard-text" size={24} color="#FFF" />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4F7FB' },
  topSection: {
    padding: 16,
    zIndex: 10,
  },
  locationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.05, shadowRadius: 8, elevation: 3,
  },
  locationText: {
    flex: 1,
    marginLeft: 8,
    fontSize: 14,
    color: '#2D3748',
    fontWeight: '500',
  },
  changeLocationText: {
    color: '#007BFF',
    fontSize: 14,
    fontWeight: '600',
  },
  placesContainer: {
    position: 'absolute',
    top: 16, left: 16, right: 16,
    zIndex: 20,
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 8, elevation: 5,
    minHeight: 50,
  },
  closePlacesBtn: {
    padding: 12,
    justifyContent: 'flex-start',
  },
  searchContainer: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF',
    paddingHorizontal: 16, borderRadius: 12, height: 50,
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05, shadowRadius: 8, elevation: 3,
  },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 16, color: '#2D3748', outlineStyle: 'none' as any },
  webFallbackContainer: { flex: 1, paddingHorizontal: 20, paddingTop: 10 },
  webFallbackTitle: { fontSize: 18, fontWeight: '700', color: '#1A365D', marginBottom: 8 },
  webFallbackText: { fontSize: 14, color: '#4A5568', marginBottom: 20 },
  resultCard: { backgroundColor: '#FFF', padding: 16, borderRadius: 12, marginBottom: 12 },
  pharmName: { fontSize: 16, fontWeight: '700', color: '#1A365D' },
  pharmDistance: { fontSize: 13, color: '#007BFF', fontWeight: '600', marginTop: 2 },
  pharmAddress: { fontSize: 14, color: '#718096', marginBottom: 8 },
  divider: { height: 1, backgroundColor: '#E2E8F0', marginVertical: 8 },
  pharmItem: { fontSize: 14, color: '#2D3748' },
  fab: {
    position: 'absolute', bottom: 20, right: 20, backgroundColor: '#007BFF',
    width: 56, height: 56, borderRadius: 28, justifyContent: 'center', alignItems: 'center',
    shadowColor: '#007BFF', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8,
  },
});
