import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, TouchableOpacity, Platform, TextInput, Modal, Pressable, Linking } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { supabase } from '@backend/supabase';
import { MaterialCommunityIcons, Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp, ZoomIn, FadeIn } from 'react-native-reanimated';
import { parsePostGISPoint, pharmacyDistance } from '../../../utils/location';
import { useCustomerArea } from '../../../hooks/useCustomerArea';
import { Image } from 'expo-image';
import { useAuthStore } from '../../../store/useAuthStore';
import PharmacyMap from '../../../components/PharmacyMap';

const getAvatarUrl = (userData: any) => {
  if (!userData) return null;
  if (Array.isArray(userData)) return userData[0]?.avatar_url;
  return userData.avatar_url;
};

export default function PharmacyDetails() {
  const { id } = useLocalSearchParams();
  const router = useRouter();

  const [pharmacy, setPharmacy] = useState<any>(null);
  const [inventory, setInventory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { area } = useCustomerArea();
  const distance = pharmacyDistance(pharmacy?.location, area)?.toFixed(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMedicine, setSelectedMedicine] = useState<any>(null);
  
  const { user } = useAuthStore();
  const [isFavorite, setIsFavorite] = useState(false);

  useFocusEffect(useCallback(() => {
    if (!id) return;
    const controller = new AbortController();
    supabase.from('inventory').select('*').eq('pharmacy_id', id).order('name')
      .abortSignal(controller.signal).then(({ data }) => {
        if (data && !controller.signal.aborted) setInventory(data);
      });
    return () => controller.abort();
  }, [id]));

  useEffect(() => {
    fetchData();
    fetchFavoriteStatus();
  }, [id]);

  const fetchFavoriteStatus = async () => {
    if (!id || !user) return;
    const { data } = await supabase
      .from('favorite_pharmacies')
      .select('*')
      .match({ customer_id: user.id, pharmacy_id: id })
      .single();
    if (data) setIsFavorite(true);
  };

  const toggleFavorite = async () => {
    if (!user || !id) return;
    const newStatus = !isFavorite;
    setIsFavorite(newStatus);
    if (!newStatus) {
      await supabase.from('favorite_pharmacies').delete().match({ customer_id: user.id, pharmacy_id: id });
    } else {
      await supabase.from('favorite_pharmacies').insert({ customer_id: user.id, pharmacy_id: id });
    }
  };

  const fetchData = async () => {
    if (!id) return;
    
    try {
      // Fetch Pharmacy
      const { data: pharmData } = await supabase
        .from('pharmacies')
        .select('*, users(avatar_url)')
        .eq('id', id)
        .single();
        
      setPharmacy(pharmData);

    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#0066FF" />
      </View>
    );
  }

  if (!pharmacy) {
    return (
      <View style={styles.loadingContainer}>
        <Text>Pharmacy not found.</Text>
      </View>
    );
  }

  const canDeliver = pharmacy.is_approved && pharmacy.delivery_enabled;
  function openOrder(itemId?: string) {
    setSelectedMedicine(null);
    router.push({ pathname: '/(customer)/delivery-orders', params: {
      shopId: String(pharmacy.id), itemId: itemId ?? '', orderToken: String(Date.now()),
    } });
  }

  const filteredInventory = inventory.filter(item => 
    item.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
    (item.company && item.company.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 150 }} keyboardShouldPersistTaps="handled">
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color="#111827" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Pharmacy Details</Text>
        <TouchableOpacity style={styles.backBtn} onPress={toggleFavorite}>
          <Ionicons name={isFavorite ? "heart" : "heart-outline"} size={24} color={isFavorite ? "#EF4444" : "#111827"} />
        </TouchableOpacity>
      </View>

      {/* Info Card */}
      <Animated.View entering={FadeInDown.delay(100).springify()} style={styles.infoCard}>
        <View style={styles.infoHeader}>
          {getAvatarUrl(pharmacy.users) ? (
            <Image source={{ uri: getAvatarUrl(pharmacy.users) }} style={styles.iconBox} contentFit="cover" />
          ) : (
            <View style={styles.iconBox}>
              <MaterialCommunityIcons name="storefront" size={40} color="#0066FF" />
            </View>
          )}
          <View style={{ flex: 1, marginLeft: 16 }}>
            <Text style={styles.pharmacyName}>{pharmacy.name}</Text>
            {pharmacy.is_approved && (
              <View style={styles.verifiedBadge}>
                <MaterialCommunityIcons name="check-decagram" size={14} color="#10B981" />
                <Text style={styles.verifiedText}>Verified Partner</Text>
              </View>
            )}
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.infoRow}>
          <MaterialCommunityIcons name="map-marker-outline" size={20} color="#6B7280" />
          <Text style={styles.infoText}>{pharmacy.address || 'Address not provided'}</Text>
        </View>

        {distance && (
          <View style={[styles.infoRow, { marginTop: 12 }]}>
            <MaterialCommunityIcons name="map-marker-distance" size={20} color="#0066FF" />
            <Text style={[styles.infoText, { color: '#0066FF', fontWeight: '600' }]}>{distance} km away</Text>
          </View>
        )}
        
        {pharmacy.is_approved && pharmacy.messaging_enabled && (
          <TouchableOpacity style={[styles.infoRow, { marginTop: 16 }]}
            onPress={() => router.push({ pathname: '/(customer)/chat',
              params: { peer: pharmacy.user_id, name: pharmacy.name, requestId: '' } })}>
            <Ionicons name="chatbubble-outline" size={20} color="#0066FF" />
            <Text style={[styles.infoText, { color: '#0066FF', fontWeight: '700' }]}>Message pharmacy</Text>
          </TouchableOpacity>
        )}
        {/* Pharmacy Map and Directions */}
        {pharmacy.location && parsePostGISPoint(pharmacy.location) && (
          <View style={styles.mapContainer}>
            <PharmacyMap location={parsePostGISPoint(pharmacy.location)!} />
            <TouchableOpacity 
              style={styles.directionsBtn}
              onPress={() => {
                const coords = parsePostGISPoint(pharmacy.location);
                if (coords) {
                  Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${coords.latitude},${coords.longitude}`);
                }
              }}
            >
              <Ionicons name="navigate" size={20} color="#FFF" />
              <Text style={styles.directionsBtnText}>Get Directions</Text>
            </TouchableOpacity>
          </View>
        )}
      </Animated.View>

      {/* Inventory Section */}
      <Animated.View entering={FadeInDown.delay(200).springify()} style={styles.inventorySection}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 }}>
          <Text style={[styles.sectionTitle, { flex: 1, marginBottom: 0 }]}>Available Medicines</Text>
          {canDeliver ? (
            <TouchableOpacity accessibilityRole="button" style={[styles.directionsBtn, { borderRadius: 12, padding: 10, paddingVertical: 11 }]}
              onPress={() => openOrder()}>
              <Ionicons name="cart-outline" size={18} color="#FFF" />
              <Text style={[styles.directionsBtnText, { fontSize: 14 }]}>Order Now</Text>
            </TouchableOpacity>
          ) : <Text style={{ color: '#64748B', flexShrink: 1 }}>Delivery unavailable</Text>}
        </View>
        
        <View style={styles.searchContainer}>
          <Ionicons name="search" size={20} color="#94A3B8" style={styles.searchIcon} />
          <TextInput 
            style={styles.searchInput}
            placeholder="Search medicines here..."
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>
        
        {filteredInventory.length === 0 ? (
          <View style={styles.emptyState}>
            <MaterialCommunityIcons name="pill" size={48} color="#D1D5DB" />
            <Text style={styles.emptyText}>
              {searchQuery ? "No medicines match your search." : "This pharmacy hasn't listed any medicines yet."}
            </Text>
          </View>
        ) : (
          filteredInventory.map((item, index) => (
            <TouchableOpacity 
              key={item.id} 
              activeOpacity={0.7} 
              onPress={() => setSelectedMedicine(item)}
            >
              <Animated.View entering={FadeInDown.delay(250 + (index * 50)).springify()} style={styles.medicineCard}>
              {item.image_url ? (
                 <Image source={{ uri: item.image_url }} style={styles.medicineImage} />
              ) : (
                <View style={styles.medicineImagePlaceholder}>
                  <MaterialCommunityIcons name="pill" size={24} color="#9CA3AF" />
                </View>
              )}
              
              <View style={styles.medicineInfo}>
                <Text style={styles.medicineName}>{item.name}</Text>
                {item.company && <Text style={styles.medicineCompany}>{item.company}</Text>}
                
                <View style={styles.medicineDetailsRow}>
                  {item.milligrams && <Text style={styles.medicineMg}>{item.milligrams}</Text>}
                  <Text style={styles.medicinePrice}>Rs. {item.price}</Text>
                </View>
                
                <Text style={styles.medicineStock}>
                  {item.stock > 0 ? `${item.stock} in stock` : 'Out of stock'}
                </Text>
              </View>

              </Animated.View>
            </TouchableOpacity>
          ))
        )}
      </Animated.View>

      {/* Medicine Details Modal */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={!!selectedMedicine}
        onRequestClose={() => setSelectedMedicine(null)}
      >
        <View style={styles.modalOverlay}>
          {selectedMedicine && (
            <Animated.View 
              entering={FadeInUp.springify().damping(16).stiffness(100)} 
              style={styles.modalContent}
            >
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Medicine Details</Text>
                <TouchableOpacity onPress={() => setSelectedMedicine(null)} style={styles.closeBtn}>
                  <Ionicons name="close" size={24} color="#111827" />
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.modalBody}>
                <Animated.View entering={ZoomIn.delay(150).springify().damping(14)}>
                  {selectedMedicine.image_url ? (
                     <Image source={{ uri: selectedMedicine.image_url }} style={styles.modalImage} contentFit="contain" />
                  ) : (
                    <View style={styles.modalImagePlaceholder}>
                      <MaterialCommunityIcons name="pill" size={64} color="#9CA3AF" />
                    </View>
                  )}
                </Animated.View>

                <Animated.View entering={FadeInUp.delay(200).springify()}>
                  <Text style={styles.modalMedName}>{selectedMedicine.name}</Text>
                  {selectedMedicine.company && <Text style={styles.modalMedCompany}>{selectedMedicine.company}</Text>}
                </Animated.View>

                <Animated.View entering={FadeInUp.delay(300).springify()} style={styles.modalTags}>
                  {selectedMedicine.milligrams && (
                    <View style={styles.modalTag}>
                      <Text style={styles.modalTagText}>{selectedMedicine.milligrams}</Text>
                    </View>
                  )}
                  {selectedMedicine.requires_prescription && (
                    <View style={[styles.modalTag, { backgroundColor: '#FEF2F2' }]}>
                      <MaterialCommunityIcons name="file-document-outline" size={14} color="#EF4444" />
                      <Text style={[styles.modalTagText, { color: '#EF4444', marginLeft: 4 }]}>Prescription Required</Text>
                    </View>
                  )}
                </Animated.View>

                <Animated.View entering={FadeInUp.delay(400).springify()}>
                  <View style={styles.modalPriceRow}>
                    <Text style={styles.modalPriceLabel}>Price:</Text>
                    <Text style={styles.modalPriceValue}>Rs. {selectedMedicine.price}</Text>
                  </View>

                  <View style={styles.modalPriceRow}>
                    <Text style={styles.modalPriceLabel}>Availability:</Text>
                    <Text style={[styles.modalPriceValue, { color: selectedMedicine.stock > 0 ? '#10B981' : '#EF4444' }]}>
                      {selectedMedicine.stock > 0 ? `${selectedMedicine.stock} in stock` : 'Out of stock'}
                    </Text>
                  </View>
                </Animated.View>

                {selectedMedicine.description && (
                  <Animated.View entering={FadeInUp.delay(500).springify()} style={styles.modalDescriptionBox}>
                    <Text style={styles.modalDescriptionTitle}>Description</Text>
                    <Text style={styles.modalDescriptionText}>{selectedMedicine.description}</Text>
                  </Animated.View>
                )}
                
                {canDeliver && selectedMedicine.stock > 0 && selectedMedicine.price > 0 && (
                  <TouchableOpacity style={styles.modalBuyBtn} onPress={() => openOrder(String(selectedMedicine.id))}>
                    <Text style={styles.modalBuyBtnText}>Order this medicine</Text>
                  </TouchableOpacity>
                )}
                <View style={{ height: 40 }} />
              </ScrollView>
            </Animated.View>
          )}
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: Platform.OS === 'ios' ? 60 : 40,
    paddingBottom: 20,
    backgroundColor: '#FFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
  },
  infoCard: {
    margin: 24,
    backgroundColor: '#FFF',
    borderRadius: 24,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 3,
  },
  infoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconBox: {
    width: 80,
    height: 80,
    borderRadius: 20,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  pharmacyName: {
    fontSize: 20,
    fontWeight: '800',
    color: '#111827',
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    alignSelf: 'flex-start',
    marginTop: 8,
  },
  verifiedText: {
    color: '#10B981',
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 4,
  },
  divider: {
    height: 1,
    backgroundColor: '#F3F4F6',
    marginVertical: 20,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  infoText: {
    flex: 1,
    marginLeft: 12,
    fontSize: 14,
    color: '#4B5563',
    lineHeight: 20,
  },
  inventorySection: {
    paddingHorizontal: 24,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 16,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  searchIcon: {
    marginRight: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    color: '#0F172A',
  },
  emptyState: {
    alignItems: 'center',
    padding: 32,
    backgroundColor: '#FFF',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#F3F4F6',
    borderStyle: 'dashed',
  },
  emptyText: {
    marginTop: 12,
    color: '#9CA3AF',
    textAlign: 'center',
    fontSize: 14,
  },
  medicineCard: {
    flexDirection: 'row',
    backgroundColor: '#FFF',
    padding: 16,
    borderRadius: 20,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 2,
    alignItems: 'center',
  },
  medicineImage: {
    width: 60,
    height: 60,
    borderRadius: 12,
    backgroundColor: '#F3F4F6',
  },
  medicineImagePlaceholder: {
    width: 60,
    height: 60,
    borderRadius: 12,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  medicineInfo: {
    flex: 1,
    marginLeft: 16,
  },
  medicineName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
  },
  medicineCompany: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  medicineDetailsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  medicineMg: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4B5563',
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    marginRight: 8,
  },
  medicinePrice: {
    fontSize: 14,
    fontWeight: '700',
    color: '#10B981',
  },
  medicineStock: {
    fontSize: 12,
    color: '#9CA3AF',
    marginTop: 6,
  },
  orderBtn: {
    backgroundColor: '#0066FF',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
    marginLeft: 12,
  },
  orderBtnDisabled: {
    backgroundColor: '#F3F4F6',
  },
  orderBtnText: {
    color: '#FFF',
    fontWeight: '600',
    fontSize: 14,
  },
  orderBtnTextDisabled: {
    color: '#9CA3AF',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#FFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
    minHeight: '50%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
  },
  closeBtn: {
    padding: 4,
  },
  modalBody: {
    padding: 24,
  },
  modalImage: {
    width: '100%',
    height: 200,
    borderRadius: 16,
    backgroundColor: '#F9FAFB',
    marginBottom: 20,
  },
  modalImagePlaceholder: {
    width: '100%',
    height: 200,
    borderRadius: 16,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  modalMedName: {
    fontSize: 24,
    fontWeight: '800',
    color: '#111827',
  },
  modalMedCompany: {
    fontSize: 16,
    color: '#6B7280',
    marginTop: 4,
  },
  modalTags: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 24,
    flexWrap: 'wrap',
    gap: 8,
  },
  modalTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  modalTagText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#4B5563',
  },
  modalPriceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  modalPriceLabel: {
    fontSize: 16,
    color: '#4B5563',
    fontWeight: '500',
  },
  modalPriceValue: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
  },
  modalDescriptionBox: {
    marginTop: 24,
    backgroundColor: '#F9FAFB',
    padding: 16,
    borderRadius: 12,
  },
  modalDescriptionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#374151',
    marginBottom: 8,
  },
  modalDescriptionText: {
    fontSize: 14,
    color: '#4B5563',
    lineHeight: 22,
  },
  modalBuyBtn: {
    backgroundColor: '#0066FF',
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
    marginTop: 32,
    marginBottom: 40,
  },
  modalBuyBtnText: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: '700',
  },
  mapContainer: {
    marginTop: 24,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  mapView: {
    width: '100%',
    height: 160,
  },
  webMapFallback: {
    width: '100%',
    height: 160,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  directionsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0066FF',
    paddingVertical: 14,
    gap: 8,
  },
  directionsBtnText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '700',
  }
});
