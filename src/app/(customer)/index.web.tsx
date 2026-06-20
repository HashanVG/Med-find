import React, { useState } from 'react';
import { View, Text, StyleSheet, TextInput, Dimensions, TouchableOpacity } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { supabase } from '../../services/supabase';

// This is a web-only fallback screen because react-native-maps requires 
// native iOS/Android SDKs and crashes the web bundler.
export default function CustomerHomeWeb() {
  const [searchQuery, setSearchQuery] = useState('');
  const [pharmacies, setPharmacies] = useState<any[]>([]);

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
        invData.forEach(item => {
          const pharm = item.pharmacies as any;
          if (!pharm) return;
          if (!groupedPharmacies[pharm.id]) {
            groupedPharmacies[pharm.id] = { ...pharm, items: [] };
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
    }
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
      </View>

      <View style={styles.webFallbackContainer}>
        <Text style={styles.webFallbackTitle}>Interactive Map is Mobile Only</Text>
        <Text style={styles.webFallbackText}>
          The Google Maps integration runs natively on iOS and Android. 
          For the web preview, here are the search results in a list instead:
        </Text>
        
        {pharmacies.map(pharm => (
          <View key={pharm.id} style={styles.resultCard}>
            <Text style={styles.pharmName}>{pharm.name}</Text>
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
  searchContainer: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF',
    margin: 16, paddingHorizontal: 16, borderRadius: 12, height: 50,
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05, shadowRadius: 8, elevation: 3,
  },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 16, color: '#2D3748' },
  webFallbackContainer: { flex: 1, paddingHorizontal: 20, paddingTop: 10 },
  webFallbackTitle: { fontSize: 18, fontWeight: '700', color: '#1A365D', marginBottom: 8 },
  webFallbackText: { fontSize: 14, color: '#4A5568', marginBottom: 20 },
  resultCard: { backgroundColor: '#FFF', padding: 16, borderRadius: 12, marginBottom: 12 },
  pharmName: { fontSize: 16, fontWeight: '700', color: '#1A365D' },
  pharmAddress: { fontSize: 14, color: '#718096', marginBottom: 8 },
  divider: { height: 1, backgroundColor: '#E2E8F0', marginVertical: 8 },
  pharmItem: { fontSize: 14, color: '#2D3748' },
  fab: {
    position: 'absolute', bottom: 20, right: 20, backgroundColor: '#007BFF',
    width: 56, height: 56, borderRadius: 28, justifyContent: 'center', alignItems: 'center',
    shadowColor: '#007BFF', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8,
  },
});
