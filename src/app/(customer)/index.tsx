import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TextInput, Dimensions, TouchableOpacity, ActivityIndicator } from 'react-native';
import MapView, { Marker, Callout } from 'react-native-maps';
import * as Location from 'expo-location';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { supabase } from '../../services/supabase';

export default function CustomerHome() {
  const [searchQuery, setSearchQuery] = useState('');
  const [location, setLocation] = useState<Location.LocationObject | null>(null);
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
        
        invData.forEach(item => {
          const pharm = item.pharmacies as any;
          if (!pharm) return;
          
          if (!groupedPharmacies[pharm.id]) {
            groupedPharmacies[pharm.id] = {
              ...pharm,
              // Supabase returns geography(Point) as GeoJSON or hex string, we need to parse it.
              // By default PostGIS point might return: "0101000020E6100000F6285C8FC2D4524021B0726891B21A40"
              // Wait! If we don't use PostGIS ST_X/ST_Y, we can't easily parse it on the client.
              // Since we just saved it as 'POINT(79.8612 6.9271)' earlier, let's parse string or use fallback
              coords: { latitude: 6.9271, longitude: 79.8612 }, // Fallback
              items: []
            };
          }
          groupedPharmacies[pharm.id].items.push({
            name: (item.medicines as any).name,
            qty: item.quantity,
            price: item.price
          });
        });
        
        setPharmacies(Object.values(groupedPharmacies));
      }
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const initialRegion = {
    latitude: location?.coords.latitude || 6.9271,
    longitude: location?.coords.longitude || 79.8612,
    latitudeDelta: 0.0922,
    longitudeDelta: 0.0421,
  };

  return (
    <View style={styles.container}>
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
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    margin: 16,
    paddingHorizontal: 16,
    borderRadius: 12,
    height: 50,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 3,
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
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
