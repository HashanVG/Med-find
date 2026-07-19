import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TextInput, Dimensions, TouchableOpacity, ActivityIndicator } from 'react-native';
import MapView, { Marker, Callout } from 'react-native-maps';
import * as Location from 'expo-location';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { supabase } from '../../services/supabase';
import { GooglePlacesAutocomplete } from 'react-native-google-places-autocomplete';
import { parsePostGISPoint, calculateDistance } from '../../utils/location';

export default function CustomerHome() {
  const [searchQuery, setSearchQuery] = useState('');
  const [location, setLocation] = useState<Location.LocationObject | null>(null);
  const [selectedLocation, setSelectedLocation] = useState<{latitude: number, longitude: number, name: string} | null>(null);
  const [showPlacesSearch, setShowPlacesSearch] = useState(false);
  const [pharmacies, setPharmacies] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    (async () => {
      let { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        console.log('Permission to access location was denied');
        return;
      }

      let location = await Location.getCurrentPositionAsync({});
      setLocation(location);
      setSelectedLocation({
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
        name: 'Current Location'
      });
    })();
  }, []);

  const handleSearch = async () => {
    if (!searchQuery) {
      setPharmacies([]);
      return;
    }
    
    setLoading(true);
    try {
      // 1. Search for medicines matching the query
      const { data: meds } = await supabase
        .from('medicines')
        .select('id')
        .ilike('name', `%${searchQuery}%`);
        
      if (!meds || meds.length === 0) {
        setPharmacies([]);
        setLoading(false);
        return;
      }
      
      const medIds = meds.map(m => m.id);

      // 2. Find inventory records with those medicine IDs
      const { data: invData } = await supabase
        .from('inventory')
        .select(`
          quantity, price,
          pharmacies ( id, name, address, location ),
          medicines ( name )
        `)
        .in('medicine_id', medIds)
        .gt('quantity', 0);
        
      if (invData) {
        // Group by pharmacy
        const groupedPharmacies: Record<string, any> = {};
        
        // Determine the reference location for distance
        const refLat = selectedLocation?.latitude || location?.coords.latitude || 6.9271;
        const refLon = selectedLocation?.longitude || location?.coords.longitude || 79.8612;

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

            groupedPharmacies[pharm.id] = {
              ...pharm,
              coords,
              distance: dist,
              items: []
            };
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
    } finally {
      setLoading(false);
    }
  };

  const initialRegion = {
    latitude: selectedLocation?.latitude || location?.coords.latitude || 6.9271,
    longitude: selectedLocation?.longitude || location?.coords.longitude || 79.8612,
    latitudeDelta: 0.0922,
    longitudeDelta: 0.0421,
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
              textInput: { height: 42, color: '#2D3748', fontSize: 16, backgroundColor: 'transparent' },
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
            {loading && <ActivityIndicator size="small" color="#007BFF" />}
          </View>
        </View>
      )}

      <MapView 
        style={styles.map}
        region={initialRegion}
        showsUserLocation={true}
      >
        {pharmacies.map(pharm => (
          <Marker
            key={pharm.id}
            coordinate={pharm.coords}
          >
            <Callout tooltip>
              <View style={styles.calloutContainer}>
                <Text style={styles.calloutTitle}>{pharm.name}</Text>
                <Text style={styles.calloutDistance}>{pharm.distance.toFixed(1)} km away</Text>
                <Text style={styles.calloutAddress}>{pharm.address}</Text>
                <View style={styles.divider} />
                {pharm.items.map((it: any, idx: number) => (
                  <Text key={idx} style={styles.calloutItem}>
                    • {it.name} - Qty: {it.qty} - Rs. {it.price}
                  </Text>
                ))}
              </View>
            </Callout>
          </Marker>
        ))}
      </MapView>

      {/* Floating Action for Medicine Request */}
      <TouchableOpacity style={styles.fab}>
        <MaterialCommunityIcons name="clipboard-text" size={24} color="#FFF" />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F4F7FB',
  },
  topSection: {
    position: 'absolute',
    top: 0, left: 0, right: 0,
    zIndex: 10,
    padding: 16,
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
    maxHeight: Dimensions.get('window').height - 100,
  },
  closePlacesBtn: {
    padding: 12,
    justifyContent: 'flex-start',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    borderRadius: 12,
    height: 50,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 3,
  },
  searchInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 16,
    color: '#2D3748',
  },
  map: {
    width: Dimensions.get('window').width,
    height: Dimensions.get('window').height,
  },
  fab: {
    position: 'absolute',
    bottom: 20,
    right: 20,
    backgroundColor: '#007BFF',
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#007BFF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  calloutContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    width: 220,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 5,
  },
  calloutTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1A365D',
  },
  calloutDistance: {
    fontSize: 12,
    color: '#007BFF',
    fontWeight: '600',
    marginTop: 2,
  },
  calloutAddress: {
    fontSize: 12,
    color: '#718096',
    marginTop: 2,
    marginBottom: 8,
  },
  divider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 4,
  },
  calloutItem: {
    fontSize: 13,
    color: '#2D3748',
    marginTop: 2,
  },
});
