import React, { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { View, Text, StyleSheet, ActivityIndicator, ScrollView, TouchableOpacity } from 'react-native';
import { supabase } from '@backend/supabase';
import { useAuthStore } from '../../store/useAuthStore';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';

export default function PharmacyHome() {
  const { user } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [pharmacyData, setPharmacyData] = useState<any>(null);
  const [activeOrdersCount, setActiveOrdersCount] = useState(0);
  const [lowStockItems, setLowStockItems] = useState<any[]>([]);

  useFocusEffect(useCallback(() => {
    fetchPharmacyProfile();
  }, [user?.id]));

  const fetchPharmacyProfile = async () => {
    if (!user) return;
    try {
      const { data, error } = await supabase
        .from('pharmacies')
        .select(`
          *,
          users (
            avatar_url
          )
        `)
        .eq('user_id', user.id)
        .single();

      if (data) {
        // Handle array response from PostgREST joins if necessary
        const userData = Array.isArray(data.users) ? data.users[0] : data.users;
        setPharmacyData({ ...data, userDetails: userData });
        await fetchDashboardData(data.id);
      }
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const fetchDashboardData = async (pharmacyId: string) => {
    try {
      const { count: ordersCount } = await supabase
        .from('delivery_orders')
        .select('*', { count: 'exact', head: true })
        .eq('pharmacy_id', pharmacyId);

      if (ordersCount !== null) setActiveOrdersCount(ordersCount);

      const { data: inventoryData } = await supabase
        .from('inventory')
        .select('*')
        .eq('pharmacy_id', pharmacyId)
        .lt('stock', 20)
        .order('stock', { ascending: true });

      if (inventoryData) setLowStockItems(inventoryData);
    } catch (error) {
      console.error('Error fetching dashboard data:', error);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#0066FF" />
      </View>
    );
  }

  if (!pharmacyData) {
    return (
      <View style={styles.center}>
        <MaterialCommunityIcons name="store-remove-outline" size={64} color="#CBD5E1" />
        <Text style={styles.pendingTitle}>Error</Text>
        <Text style={styles.pendingText}>Could not find your pharmacy profile. Please try registering again.</Text>
      </View>
    );
  }

  if (!pharmacyData.is_approved) {
    return (
      <View style={styles.center}>
        <MaterialCommunityIcons name="clock-outline" size={64} color="#D69E2E" />
        <Text style={styles.pendingTitle}>Approval Pending</Text>
        <Text style={styles.pendingText}>Your pharmacy registration is currently being reviewed by an administrator. You will gain access to the dashboard once approved.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>Welcome back,</Text>
          <Text style={styles.title} numberOfLines={1}>{pharmacyData.name}</Text>
        </View>
        <View style={styles.avatarContainer}>
          {pharmacyData.userDetails?.avatar_url ? (
            <Image 
              source={{ uri: pharmacyData.userDetails.avatar_url }} 
              style={{ width: '100%', height: '100%', borderRadius: 24 }} 
              contentFit="cover" 
            />
          ) : (
            <Text style={styles.avatarText}>{pharmacyData.name.charAt(0).toUpperCase()}</Text>
          )}
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        
        <View style={styles.statsGrid}>
          <View style={[styles.statCard, { borderLeftColor: '#0066FF', borderLeftWidth: 4 }]}>
            <View style={styles.statHeader}>
              <MaterialCommunityIcons name="text-box-check-outline" size={24} color="#0066FF" />
            </View>
            <Text style={styles.statValue}>{activeOrdersCount}</Text>
            <Text style={styles.statLabel}>Delivery Orders</Text>
          </View>
          
          <View style={[styles.statCard, { borderLeftColor: '#EF4444', borderLeftWidth: 4 }]}>
            <View style={styles.statHeader}>
              <MaterialCommunityIcons name="alert-box-outline" size={24} color="#EF4444" />
            </View>
            <Text style={[styles.statValue, { color: '#EF4444' }]}>{lowStockItems.length}</Text>
            <Text style={styles.statLabel}>Low Stock Items</Text>
          </View>
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Items Needing Attention</Text>
        </View>
        
        {lowStockItems.length === 0 ? (
          <View style={styles.emptyContainer}>
            <MaterialCommunityIcons name="check-circle" size={56} color="#10B981" />
            <Text style={styles.emptyText}>Stock levels are healthy!</Text>
            <Text style={styles.emptySubText}>You have 20 or more items for all your medicines.</Text>
          </View>
        ) : (
          lowStockItems.map(item => (
            <View key={item.id} style={styles.itemCard}>
              <View style={styles.itemImageContainer}>
                {item.image_url ? (
                  <Image source={{ uri: item.image_url }} style={styles.itemImage} contentFit="cover" />
                ) : (
                  <MaterialCommunityIcons name="pill" size={28} color="#94A3B8" />
                )}
              </View>
              <View style={styles.itemInfo}>
                <Text style={styles.itemName} numberOfLines={1}>{item.name}</Text>
                {item.company ? <Text style={styles.itemCompany} numberOfLines={1}>{item.company}</Text> : null}
              </View>
              <View style={styles.itemStatus}>
                <View style={[styles.stockBadge, item.stock === 0 && styles.stockBadgeCritical]}>
                  <Text style={[styles.stockBadgeText, item.stock === 0 && styles.stockBadgeTextCritical]}>
                    {item.stock} left
                  </Text>
                </View>
              </View>
            </View>
          ))
        )}

      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    padding: 24,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 32,
    paddingBottom: 20,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  greeting: {
    fontSize: 14,
    color: '#64748B',
    fontWeight: '600',
    marginBottom: 4,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: '#0F172A',
    maxWidth: 240,
  },
  avatarContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#E0E7FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 20,
    fontWeight: '700',
    color: '#4338CA',
  },
  pendingTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: '#D69E2E',
    marginTop: 16,
    marginBottom: 12,
  },
  pendingText: {
    fontSize: 16,
    color: '#475569',
    textAlign: 'center',
    lineHeight: 24,
  },
  statsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 32,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    padding: 20,
    borderRadius: 20,
    marginHorizontal: 6,
    shadowColor: '#64748B',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 16,
    elevation: 4,
  },
  statHeader: {
    marginBottom: 12,
  },
  statValue: {
    fontSize: 32,
    fontWeight: '800',
    color: '#0F172A',
  },
  statLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 4,
  },
  sectionHeader: {
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  emptyContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#F1F5F9',
    borderStyle: 'dashed',
  },
  emptyText: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 16,
  },
  emptySubText: {
    fontSize: 14,
    color: '#64748B',
    marginTop: 8,
    textAlign: 'center',
  },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderRadius: 16,
    marginBottom: 12,
    shadowColor: '#64748B',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  itemImageContainer: {
    width: 56,
    height: 56,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    marginRight: 16,
  },
  itemImage: {
    width: '100%',
    height: '100%',
  },
  itemInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  itemName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 4,
  },
  itemCompany: {
    fontSize: 13,
    color: '#64748B',
  },
  itemStatus: {
    justifyContent: 'center',
    alignItems: 'flex-end',
    marginLeft: 12,
  },
  stockBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  stockBadgeCritical: {
    backgroundColor: '#FEE2E2',
  },
  stockBadgeText: {
    color: '#D97706',
    fontSize: 12,
    fontWeight: '800',
  },
  stockBadgeTextCritical: {
    color: '#DC2626',
  },
});
