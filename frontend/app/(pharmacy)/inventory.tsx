import React, { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { 
  View, 
  Text, 
  StyleSheet, 
  FlatList, 
  TouchableOpacity, 
  ActivityIndicator, 
  AppState,
  Alert, 
  Modal, 
  TextInput, 
  ScrollView, 
  KeyboardAvoidingView, 
  Platform 
} from 'react-native';
import { MaterialCommunityIcons, Ionicons } from '@expo/vector-icons';
import { supabase } from '@backend/supabase';
import { useAuthStore } from '../../store/useAuthStore';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';

export default function PharmacyInventory() {
  const { user } = useAuthStore();
  const [inventory, setInventory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Modal state
  const [modalVisible, setModalVisible] = useState(false);
  const [editingItem, setEditingItem] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  
  // Form state
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [milligrams, setMilligrams] = useState('');
  const [stock, setStock] = useState('');
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  
  const [searchQuery, setSearchQuery] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  
  const [pharmacyId, setPharmacyId] = useState<string | null>(null);

  const [stockWarning, setStockWarning] = useState('');
  const latest = useRef(0);
  const fetchInventory = useCallback(async (pId: string) => {
    const request = ++latest.current;
    try {
      const { data, error } = await supabase
        .from('inventory')
        .select('*')
        .eq('pharmacy_id', pId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      if (request === latest.current) setInventory(data || []);
    } catch (error) {
      console.error(error);
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    if (!user) return;
    let active = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    supabase.from('pharmacies').select('id').eq('user_id', user.id).single()
      .then(({ data }) => {
        if (!active) return;
        if (!data) {
          setLoading(false);
          return;
        }
        setPharmacyId(data.id);
        let refreshing = false;
        const refresh = async () => {
          if (refreshing || AppState.currentState === 'background') return;
          refreshing = true;
          await fetchInventory(data.id);
          refreshing = false;
        };
        refresh();
        timer = setInterval(refresh, 10000);
      });
    return () => {
      active = false;
      latest.current++;
      clearInterval(timer);
    };
  }, [user?.id, fetchInventory]));

  const handleOpenAddModal = () => {
    setStockWarning('');
    setEditingItem(null);
    setName('');
    setCompany('');
    setMilligrams('');
    setStock('');
    setPrice('');
    setDescription('');
    setImageUrl(null);
    setModalVisible(true);
  };

  const handleEditItem = (item: any) => {
    setEditingItem(item);
    setStockWarning('');
    setName(item.name);
    setCompany(item.company || '');
    setMilligrams(item.milligrams || '');
    setStock(item.stock.toString());
    setPrice(item.price.toString());
    setDescription(item.description || '');
    setImageUrl(item.image_url || null);
    setModalVisible(true);
  };

  const handleDelete = (id: string) => {
    Alert.alert('Confirm Delete', 'Are you sure you want to remove this item?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
          try {
            const { error } = await supabase.from('inventory').delete().eq('id', id);
            if (error) throw error;
            fetchInventory(pharmacyId!);
          } catch (error: any) {
            Alert.alert('Error', error.message);
          }
      }}
    ]);
  };

  const pickImage = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.7,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        uploadImage(result.assets[0].uri);
      }
    } catch (error) {
      console.error('Error picking image:', error);
      Alert.alert('Error', 'Failed to pick image');
    }
  };

  const uploadImage = async (uri: string) => {
    if (!pharmacyId) return;
    setUploadingImage(true);
    try {
      const response = await fetch(uri);
      const blob = await response.blob();
      
      const fileExt = uri.split('.').pop() || 'jpeg';
      const fileName = `${pharmacyId}-${Math.random().toString(36).substring(7)}.${fileExt}`;
      const filePath = `${fileName}`; // bucket is 'medicines'

      const { error: uploadError } = await supabase.storage
        .from('medicines')
        .upload(filePath, blob);

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('medicines')
        .getPublicUrl(filePath);

      setImageUrl(publicUrl);
    } catch (error: any) {
      console.error('Upload Error:', error);
      Alert.alert('Error', 'Failed to upload image');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSave = async () => {
    if (!name || !stock || !price) {
      Alert.alert('Missing Fields', 'Please fill in Name, Stock, and Price.');
      return;
    }

    const parsedStock = parseInt(stock, 10);
    const parsedPrice = parseFloat(price);

    if (isNaN(parsedStock) || parsedStock < 0) {
      Alert.alert('Invalid Input', 'Please enter a valid stock quantity.');
      return;
    }

    if (isNaN(parsedPrice) || parsedPrice < 0) {
      Alert.alert('Invalid Input', 'Please enter a valid price.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        pharmacy_id: pharmacyId,
        name,
        company,
        milligrams,
        stock: parsedStock,
        price: parsedPrice,
        description,
        image_url: imageUrl,
        updated_at: new Date().toISOString()
      };

      if (editingItem) {
        // A checkout may have reduced stock since the editor was opened.
        const { data, error } = await supabase
          .from('inventory')
          .update(payload)
          .eq('pharmacy_id', pharmacyId)
          .eq('id', editingItem.id)
          .eq('stock', editingItem.stock)
          .select('id').maybeSingle();
        if (error) throw error;
        if (!data) {
          setStockWarning('Stock changed. Close this form and reopen the item to review the latest quantity.');
          await fetchInventory(pharmacyId!);
          return;
        }
        
        Alert.alert('Success', 'Medicine updated successfully!');
      } else {
        const { error } = await supabase
          .from('inventory')
          .insert([payload]);
        if (error) throw error;
        
        Alert.alert('Success', 'Medicine added successfully!');
      }

      setModalVisible(false);
      fetchInventory(pharmacyId!);
    } catch (error: any) {
      Alert.alert('Failed', `Could not save the medicine: ${error.message}`);
    } finally {
      setSaving(false);
    }
  };

  const renderInventoryItem = ({ item }: { item: any }) => (
    <View style={styles.card}>
      <View style={styles.cardImageContainer}>
        {item.image_url ? (
          <Image source={{ uri: item.image_url }} style={styles.cardImage} contentFit="cover" />
        ) : (
          <View style={styles.cardImagePlaceholder}>
            <MaterialCommunityIcons name="pill" size={32} color="#CBD5E1" />
          </View>
        )}
      </View>
      <View style={styles.cardContent}>
        <View style={styles.cardHeader}>
          <Text style={styles.itemName} numberOfLines={1}>{item.name}</Text>
          <View style={styles.actionButtons}>
            <TouchableOpacity style={styles.iconBtn} onPress={() => handleEditItem(item)}>
              <MaterialCommunityIcons name="pencil" size={18} color="#64748B" />
            </TouchableOpacity>
            <TouchableOpacity style={styles.iconBtn} onPress={() => handleDelete(item.id)}>
              <MaterialCommunityIcons name="delete" size={18} color="#EF4444" />
            </TouchableOpacity>
          </View>
        </View>
        
        {(item.company || item.milligrams) ? (
          <Text style={styles.itemGeneric} numberOfLines={1}>
            {item.company} {item.milligrams ? `• ${item.milligrams}` : ''}
          </Text>
        ) : null}

        <View style={styles.cardFooter}>
          <Text style={styles.itemPrice}>Rs. {parseFloat(item.price).toFixed(2)}</Text>
          <View style={[styles.stockBadge, item.stock <= 0 && styles.stockBadgeOut]}>
            <Text style={[styles.stockText, item.stock <= 0 && styles.stockTextOut]}>
              {item.stock > 0 ? `${item.stock} in stock` : 'Out of stock'}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );

  const filteredInventory = inventory.filter(item => 
    item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (item.company && item.company.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Inventory</Text>
        <TouchableOpacity style={styles.addBtn} onPress={handleOpenAddModal}>
          <MaterialCommunityIcons name="plus" size={20} color="#FFF" />
          <Text style={styles.addBtnText}>Add Item</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.searchWrapper}>
        <View style={styles.searchContainer}>
          <Ionicons name="search" size={22} color="#94A3B8" style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search inventory..."
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onChangeText={(text) => {
              setSearchQuery(text);
              setShowDropdown(true);
            }}
            onFocus={() => setShowDropdown(true)}
            onBlur={() => setTimeout(() => setShowDropdown(false), 200)}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => { setSearchQuery(''); setShowDropdown(false); }} style={styles.clearBtn}>
              <Ionicons name="close-circle" size={20} color="#94A3B8" />
            </TouchableOpacity>
          )}
        </View>

        {showDropdown && searchQuery.length > 0 && filteredInventory.length > 0 && (
          <View style={styles.dropdown}>
            <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 240 }} showsVerticalScrollIndicator={false}>
              {filteredInventory.slice(0, 6).map((item, index) => (
                <TouchableOpacity 
                  key={item.id} 
                  style={[styles.dropdownItem, index === filteredInventory.slice(0, 6).length - 1 && { borderBottomWidth: 0 }]}
                  onPress={() => {
                    setSearchQuery(item.name);
                    setShowDropdown(false);
                  }}
                >
                  <View style={styles.dropdownIconContainer}>
                    <MaterialCommunityIcons name="pill" size={18} color="#0066FF" />
                  </View>
                  <View style={styles.dropdownContent}>
                    <Text style={styles.dropdownItemText} numberOfLines={1}>{item.name}</Text>
                    {item.company ? <Text style={styles.dropdownItemSub} numberOfLines={1}>{item.company}</Text> : null}
                  </View>
                  <Text style={styles.dropdownItemPrice}>Rs. {parseFloat(item.price).toFixed(2)}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#0066FF" style={{ marginTop: 40 }} />
      ) : inventory.length === 0 ? (
        <View style={styles.emptyContainer}>
          <MaterialCommunityIcons name="package-variant-closed" size={64} color="#CBD5E1" />
          <Text style={styles.emptyText}>No medicines yet</Text>
          <Text style={styles.emptySubText}>Add items to your inventory to start selling.</Text>
        </View>
      ) : filteredInventory.length === 0 ? (
        <View style={styles.emptyContainer}>
          <MaterialCommunityIcons name="magnify" size={64} color="#CBD5E1" />
          <Text style={styles.emptyText}>No results found</Text>
          <Text style={styles.emptySubText}>Try a different search term.</Text>
        </View>
      ) : (
        <FlatList
          data={filteredInventory}
          keyExtractor={(item) => item.id}
          renderItem={renderInventoryItem}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
        />
      )}

      {/* Add/Edit Modal */}
      <Modal visible={modalVisible} animationType="slide" transparent>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editingItem ? 'Edit Medicine' : 'New Medicine'}</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)} style={styles.closeBtn}>
                <MaterialCommunityIcons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>
            
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
              
              {/* Image Picker */}
              <TouchableOpacity style={styles.imagePicker} onPress={pickImage} disabled={uploadingImage}>
                {uploadingImage ? (
                  <ActivityIndicator color="#0066FF" />
                ) : imageUrl ? (
                  <>
                    <Image source={{ uri: imageUrl }} style={styles.previewImage} contentFit="cover" />
                    <View style={styles.editImageOverlay}>
                      <Ionicons name="camera" size={20} color="#FFF" />
                    </View>
                  </>
                ) : (
                  <View style={styles.imagePlaceholder}>
                    <Ionicons name="image-outline" size={32} color="#9CA3AF" />
                    <Text style={styles.imagePlaceholderText}>Add Photo</Text>
                  </View>
                )}
              </TouchableOpacity>

              <Text style={styles.label}>Medicine Name *</Text>
              <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="e.g. Panadol Extra" placeholderTextColor="#9CA3AF" />
              
              <View style={styles.row}>
                <View style={styles.col}>
                  <Text style={styles.label}>Company</Text>
                  <TextInput style={styles.input} value={company} onChangeText={setCompany} placeholder="e.g. GSK" placeholderTextColor="#9CA3AF" />
                </View>
                <View style={styles.col}>
                  <Text style={styles.label}>Dosage</Text>
                  <TextInput style={styles.input} value={milligrams} onChangeText={setMilligrams} placeholder="e.g. 500mg" placeholderTextColor="#9CA3AF" />
                </View>
              </View>

              <View style={styles.row}>
                <View style={styles.col}>
                  <Text style={styles.label}>Stock *</Text>
                  <TextInput style={styles.input} keyboardType="numeric" value={stock} onChangeText={setStock} placeholder="0" placeholderTextColor="#9CA3AF" />
                  {!!stockWarning && <Text style={{ color: '#B91C1C' }}>{stockWarning}</Text>}
                </View>
                <View style={styles.col}>
                  <Text style={styles.label}>Price (Rs.) *</Text>
                  <TextInput style={styles.input} keyboardType="numeric" value={price} onChangeText={setPrice} placeholder="0.00" placeholderTextColor="#9CA3AF" />
                </View>
              </View>

              <Text style={styles.label}>Description</Text>
              <TextInput 
                style={[styles.input, styles.textArea]} 
                value={description} 
                onChangeText={setDescription} 
                placeholder="Details about usage, side effects, etc." 
                placeholderTextColor="#9CA3AF"
                multiline
                numberOfLines={3}
              />

              <TouchableOpacity 
                style={[styles.saveBtn, saving && { opacity: 0.7 }]} 
                onPress={handleSave}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator color="#FFF" />
                ) : (
                  <Text style={styles.saveBtnText}>{editingItem ? 'Save Changes' : 'Add to Inventory'}</Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 24,
    paddingTop: 32,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  searchWrapper: {
    marginHorizontal: 16,
    marginTop: 20,
    zIndex: 50, // Ensures the dropdown renders above the list
    elevation: 50,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0066FF',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 6,
  },
  searchIcon: { marginRight: 10 },
  searchInput: {
    flex: 1,
    fontSize: 16,
    color: '#0F172A',
    fontWeight: '600',
  },
  clearBtn: { padding: 4 },
  dropdown: {
    position: 'absolute',
    top: 64, // Just below the search bar
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingVertical: 8,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.1,
    shadowRadius: 24,
    elevation: 20,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    zIndex: 100,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  dropdownIconContainer: {
    backgroundColor: '#EFF6FF',
    padding: 8,
    borderRadius: 12,
    marginRight: 12,
  },
  dropdownContent: { flex: 1, paddingRight: 12 },
  dropdownItemText: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  dropdownItemSub: { fontSize: 13, color: '#64748B', marginTop: 2 },
  dropdownItemPrice: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  title: { fontSize: 24, fontWeight: '800', color: '#0F172A' },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0066FF',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
    shadowColor: '#0066FF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  addBtnText: { color: '#FFF', fontWeight: '700', marginLeft: 6, fontSize: 15 },
  list: { padding: 16 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    marginBottom: 16,
    flexDirection: 'row',
    shadowColor: '#64748B',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
    overflow: 'hidden',
    padding: 12,
  },
  cardImageContainer: {
    width: 80,
    height: 80,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#F1F5F9',
  },
  cardImage: { width: '100%', height: '100%' },
  cardImagePlaceholder: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  cardContent: { flex: 1, paddingLeft: 16, justifyContent: 'center' },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  itemName: { fontSize: 17, fontWeight: '700', color: '#0F172A', flex: 1, marginRight: 8 },
  itemGeneric: { fontSize: 14, color: '#64748B', marginTop: 2 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 },
  itemPrice: { fontSize: 18, fontWeight: '800', color: '#0066FF' },
  stockBadge: { backgroundColor: '#ECFDF5', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  stockBadgeOut: { backgroundColor: '#FEF2F2' },
  stockText: { color: '#059669', fontSize: 12, fontWeight: '700' },
  stockTextOut: { color: '#DC2626' },
  actionButtons: { flexDirection: 'row' },
  iconBtn: { padding: 4, marginLeft: 8 },
  
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  emptyText: { fontSize: 20, fontWeight: '700', color: '#0F172A', marginTop: 16 },
  emptySubText: { fontSize: 15, color: '#64748B', marginTop: 8, textAlign: 'center', lineHeight: 22 },
  
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.4)', justifyContent: 'flex-end' },
  modalContent: { 
    backgroundColor: '#FFFFFF', 
    borderTopLeftRadius: 32, 
    borderTopRightRadius: 32, 
    padding: 24,
    height: '90%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 10,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  modalTitle: { fontSize: 24, fontWeight: '800', color: '#0F172A' },
  closeBtn: { backgroundColor: '#F1F5F9', padding: 8, borderRadius: 20 },
  
  imagePicker: {
    height: 160,
    backgroundColor: '#F8FAFC',
    borderRadius: 20,
    borderWidth: 2,
    borderColor: '#E2E8F0',
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
    overflow: 'hidden',
  },
  previewImage: { width: '100%', height: '100%' },
  editImageOverlay: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    backgroundColor: 'rgba(0,0,0,0.6)',
    padding: 8,
    borderRadius: 20,
  },
  imagePlaceholder: { alignItems: 'center' },
  imagePlaceholderText: { marginTop: 8, color: '#9CA3AF', fontWeight: '600', fontSize: 15 },
  
  label: { fontSize: 14, fontWeight: '700', color: '#334155', marginBottom: 8, marginLeft: 4 },
  input: { 
    backgroundColor: '#F8FAFC', 
    borderWidth: 1, 
    borderColor: '#E2E8F0', 
    borderRadius: 16, 
    padding: 16, 
    fontSize: 16, 
    marginBottom: 20,
    color: '#0F172A',
    fontWeight: '500'
  },
  textArea: { height: 100, textAlignVertical: 'top' },
  row: { flexDirection: 'row', gap: 16 },
  col: { flex: 1 },
  saveBtn: { 
    backgroundColor: '#0066FF', 
    paddingVertical: 18, 
    borderRadius: 16, 
    alignItems: 'center', 
    marginTop: 12,
    shadowColor: '#0066FF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 4,
  },
  saveBtnText: { color: '#FFF', fontWeight: '800', fontSize: 17 },
});
