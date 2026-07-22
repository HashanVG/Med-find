import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator } from 'react-native';
import { supabase } from '../../services/supabase';
import { useAuthStore } from '../../store/useAuthStore';
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';

export default function PharmacyMessages() {
  const { user } = useAuthStore();
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    if (user) fetchRequests();
  }, [user]);

  const fetchRequests = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('medicine_requests')
        .select(`
          *,
          users ( full_name, avatar_url )
        `)
        .eq('status', 'pending')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setRequests(data || []);
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const renderRequest = ({ item }: { item: any }) => (
    <TouchableOpacity 
      style={styles.card}
      onPress={() => router.push(`/(pharmacy)/chat?requestId=${item.id}&customerId=${item.customer_id}&customerName=${item.users?.full_name}`)}
    >
      <View style={styles.avatarContainer}>
        {item.users?.avatar_url ? (
           <Image source={{uri: item.users.avatar_url}} style={styles.avatar} contentFit="cover" />
        ) : (
           <MaterialCommunityIcons name="account-circle" size={48} color="#CBD5E1" />
        )}
      </View>
      <View style={styles.cardContent}>
        <Text style={styles.reqCustomer}>{item.users?.full_name || 'Customer'}</Text>
        <Text style={styles.reqName} numberOfLines={1}>Order: {item.notes || 'Prescription Uploaded'}</Text>
        <Text style={styles.reqTime}>{new Date(item.created_at).toLocaleDateString()}</Text>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={24} color="#CBD5E1" />
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Customer Orders</Text>

      {loading ? (
        <ActivityIndicator size="large" color="#0066FF" style={{ marginTop: 40 }} />
      ) : requests.length === 0 ? (
        <View style={styles.emptyContainer}>
          <MaterialCommunityIcons name="chat-sleep-outline" size={64} color="#CBD5E1" />
          <Text style={styles.emptyText}>No active orders to discuss.</Text>
        </View>
      ) : (
        <FlatList
          data={requests}
          keyExtractor={(item) => item.id}
          renderItem={renderRequest}
          contentContainerStyle={styles.list}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  title: { fontSize: 24, fontWeight: '800', color: '#0F172A', padding: 20, backgroundColor: '#FFF', borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  list: { padding: 16 },
  card: { 
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF', 
    borderRadius: 16, 
    padding: 16, 
    marginBottom: 12, 
    shadowColor: '#64748B', 
    shadowOffset: { width: 0, height: 4 }, 
    shadowOpacity: 0.05, 
    shadowRadius: 8, 
    elevation: 2 
  },
  avatarContainer: { marginRight: 16 },
  avatar: { width: 48, height: 48, borderRadius: 24 },
  cardContent: { flex: 1 },
  reqCustomer: { fontSize: 16, fontWeight: '700', color: '#0F172A', marginBottom: 4 },
  reqName: { fontSize: 14, color: '#475569', marginBottom: 4 },
  reqTime: { fontSize: 12, color: '#94A3B8' },
  emptyContainer: { alignItems: 'center', marginTop: 80 },
  emptyText: { textAlign: 'center', color: '#64748B', marginTop: 16, fontSize: 16, fontWeight: '500' },
});
