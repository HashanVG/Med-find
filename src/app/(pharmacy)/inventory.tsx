import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, Alert, Modal, TextInput } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { supabase } from '../../services/supabase';
import { useAuthStore } from '../../store/useAuthStore';

export default function PharmacyInventory() {
  const { user } = useAuthStore();
  const [inventory, setInventory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Modal state
  const [modalVisible, setModalVisible] = useState(false);
  const [masterMedicines, setMasterMedicines] = useState<any[]>([]);
  const [selectedMedicine, setSelectedMedicine] = useState<any>(null);
  const [quantity, setQuantity] = useState('');
  const [price, setPrice] = useState('');
  const [pharmacyId, setPharmacyId] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      fetchPharmacyIdAndInventory();
    }
  }, [user]);

  const fetchPharmacyIdAndInventory = async () => {
    try {
      const { data: pharmData } = await supabase
        .from('pharmacies')
        .select('id')
        .eq('user_id', user!.id)
        .single();

      if (pharmData) {
        setPharmacyId(pharmData.id);
        await fetchInventory(pharmData.id);
      }
    } catch (error) {
      console.error(error);
    }
  };

  const fetchInventory = async (pId: string) => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('inventory')
        .select(`
          id, quantity, price,
          medicines ( id, name, generic_name )
        `)
        .eq('pharmacy_id', pId);

      if (error) throw error;
      setInventory(data || []);
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const fetchMasterMedicines = async () => {
    try {
      const { data, error } = await supabase.from('medicines').select('*').order('name');
      if (error) throw error;
      setMasterMedicines(data || []);
    } catch (error) {
      console.error(error);
    }
  };

  const handleOpenAddModal = () => {
    fetchMasterMedicines();
    setSelectedMedicine(null);
    setQuantity('');
    setPrice('');
    setModalVisible(true);
  };

  const handleAddStock = async () => {
    if (!selectedMedicine || !quantity || !price) {
      Alert.alert('Error', 'Please fill all fields');
      return;
    }

    try {
      const { error } = await supabase
        .from('inventory')
        .upsert({
          pharmacy_id: pharmacyId,
          medicine_id: selectedMedicine.id,
          quantity: parseInt(quantity, 10),
          price: parseFloat(price)
        }, { onConflict: 'pharmacy_id,medicine_id' });

      if (error) throw error;

      Alert.alert('Success', 'Inventory updated');
      setModalVisible(false);
      fetchInventory(pharmacyId!);
    } catch (error: any) {
      Alert.alert('Error', error.message);
    }
  };

  const renderInventoryItem = ({ item }: { item: any }) => (
    <View style={styles.card}>
      <View style={styles.itemInfo}>
        <Text style={styles.itemName}>{item.medicines.name}</Text>
        <Text style={styles.itemGeneric}>{item.medicines.generic_name}</Text>
      </View>
      <View style={styles.itemStats}>
        <Text style={styles.itemStock}>Qty: {item.quantity}</Text>
        <Text style={styles.itemPrice}>Rs. {item.price}</Text>
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Inventory Management</Text>
        <TouchableOpacity style={styles.addBtn} onPress={handleOpenAddModal}>
          <MaterialCommunityIcons name="plus" size={24} color="#FFF" />
          <Text style={styles.addBtnText}>Add Item</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#007BFF" style={{ marginTop: 40 }} />
      ) : inventory.length === 0 ? (
        <Text style={styles.emptyText}>Your inventory is empty. Add items to start selling.</Text>
      ) : (
        <FlatList
          data={inventory}
          keyExtractor={(item) => item.id}
          renderItem={renderInventoryItem}
          contentContainerStyle={styles.list}
        />
      )}

      {/* Add Stock Modal */}
      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Add to Inventory</Text>
            
            {/* Simple Dropdown Alternative: A horizontal list for now, ideally use a picker */}
            <Text style={styles.label}>Select Medicine</Text>
            <View style={{ height: 120, marginBottom: 16 }}>
              <FlatList 
                data={masterMedicines}
                keyExtractor={item => item.id}
                horizontal
                showsHorizontalScrollIndicator={false}
                renderItem={({ item }) => (
                  <TouchableOpacity 
                    style={[styles.medBadge, selectedMedicine?.id === item.id && styles.medBadgeActive]}
                    onPress={() => setSelectedMedicine(item)}
                  >
                    <Text style={[styles.medBadgeText, selectedMedicine?.id === item.id && styles.medBadgeTextActive]}>{item.name}</Text>
                  </TouchableOpacity>
                )}
              />
            </View>

            <Text style={styles.label}>Quantity</Text>
            <TextInput style={styles.input} keyboardType="numeric" value={quantity} onChangeText={setQuantity} placeholder="e.g. 100" />
            
            <Text style={styles.label}>Price per unit (Rs.)</Text>
            <TextInput style={styles.input} keyboardType="numeric" value={price} onChangeText={setPrice} placeholder="e.g. 15.50" />

            <View style={styles.modalActions}>
              <TouchableOpacity style={[styles.modalBtn, styles.cancelBtn]} onPress={() => setModalVisible(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, styles.saveBtn]} onPress={handleAddStock}>
                <Text style={styles.saveBtnText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4F7FB' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  title: { fontSize: 20, fontWeight: '700', color: '#1A365D' },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#007BFF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  addBtnText: { color: '#FFF', fontWeight: '600', marginLeft: 4 },
  list: { padding: 20 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  itemInfo: { flex: 1 },
  itemName: { fontSize: 16, fontWeight: '700', color: '#2D3748' },
  itemGeneric: { fontSize: 14, color: '#718096', marginTop: 2 },
  itemStats: { alignItems: 'flex-end' },
  itemStock: { fontSize: 14, fontWeight: '600', color: '#38A169', marginBottom: 4 },
  itemPrice: { fontSize: 16, fontWeight: '700', color: '#1A365D' },
  emptyText: { textAlign: 'center', color: '#718096', marginTop: 40 },
  
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#FFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24 },
  modalTitle: { fontSize: 20, fontWeight: '700', color: '#1A365D', marginBottom: 20 },
  label: { fontSize: 14, fontWeight: '600', color: '#4A5568', marginBottom: 8 },
  input: { borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 8, padding: 12, fontSize: 16, marginBottom: 16 },
  medBadge: {
    backgroundColor: '#F7FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 20,
    paddingHorizontal: 16, paddingVertical: 8, marginRight: 8, alignSelf: 'flex-start'
  },
  medBadgeActive: { backgroundColor: '#EBF8FF', borderColor: '#007BFF' },
  medBadgeText: { color: '#4A5568', fontWeight: '500' },
  medBadgeTextActive: { color: '#007BFF', fontWeight: '700' },
  modalActions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  modalBtn: { flex: 1, paddingVertical: 14, borderRadius: 10, alignItems: 'center', marginHorizontal: 5 },
  cancelBtn: { backgroundColor: '#EDF2F7' },
  saveBtn: { backgroundColor: '#007BFF' },
  cancelBtnText: { color: '#4A5568', fontWeight: '600', fontSize: 16 },
  saveBtnText: { color: '#FFF', fontWeight: '700', fontSize: 16 },
});
