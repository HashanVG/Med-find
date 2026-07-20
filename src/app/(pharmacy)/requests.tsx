import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, Alert, Modal, TextInput } from 'react-native';
import { supabase } from '../../services/supabase';
import { useAuthStore } from '../../store/useAuthStore';

export default function PharmacyRequests() {
  const { user } = useAuthStore();
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [pharmacyId, setPharmacyId] = useState<string | null>(null);

  // Modal State
  const [modalVisible, setModalVisible] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState<any>(null);
  const [price, setPrice] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) fetchPharmacyIdAndRequests();
  }, [user]);

  const fetchPharmacyIdAndRequests = async () => {
    try {
      const { data: pharmData } = await supabase
        .from('pharmacies')
        .select('id')
        .eq('user_id', user!.id)
        .single();

      if (pharmData) {
        setPharmacyId(pharmData.id);
        await fetchRequests();
      }
    } catch (error) {
      console.error(error);
    }
  };

  const fetchRequests = async () => {
    setLoading(true);
    try {
      // Fetch open requests (In a real app, filter by distance via PostGIS!)
      const { data, error } = await supabase
        .from('medicine_requests')
        .select(`
          *,
          users ( full_name )
        `)
        .eq('status', 'open')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setRequests(data || []);
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const handleRespond = async () => {
    if (!price) {
      Alert.alert('Error', 'Please enter a price quote.');
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase
        .from('request_responses')
        .insert({
          request_id: selectedRequest.id,
          pharmacy_id: pharmacyId,
          price: parseFloat(price),
          notes
        });

      if (error) throw error;

      Alert.alert('Success', 'Quote sent to customer!');
      setModalVisible(false);
      setPrice('');
      setNotes('');
    } catch (error: any) {
      Alert.alert('Error', error.message);
    } finally {
      setSubmitting(false);
    }
  };

  const renderRequest = ({ item }: { item: any }) => (
    <View style={styles.card}>
      <Text style={styles.reqName}>{item.medicine_name}</Text>
      <Text style={styles.reqCustomer}>Requested by: {item.users?.full_name}</Text>
      {item.description ? <Text style={styles.reqDesc}>{item.description}</Text> : null}
      
      <TouchableOpacity 
        style={styles.respondBtn}
        onPress={() => {
          setSelectedRequest(item);
          setModalVisible(true);
        }}
      >
        <Text style={styles.respondBtnText}>Send Quote</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Open Medicine Requests</Text>

      {loading ? (
        <ActivityIndicator size="large" color="#007BFF" style={{ marginTop: 40 }} />
      ) : requests.length === 0 ? (
        <Text style={styles.emptyText}>No open requests in your area.</Text>
      ) : (
        <FlatList
          data={requests}
          keyExtractor={(item) => item.id}
          renderItem={renderRequest}
          contentContainerStyle={styles.list}
        />
      )}

      {/* Respond Modal */}
      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Quote Price for {selectedRequest?.medicine_name}</Text>
            
            <Text style={styles.label}>Estimated Price (Rs.)</Text>
            <TextInput style={styles.input} keyboardType="numeric" value={price} onChangeText={setPrice} placeholder="e.g. 500" />
            
            <Text style={styles.label}>Notes (Optional)</Text>
            <TextInput style={styles.input} value={notes} onChangeText={setNotes} placeholder="e.g. Ready for pickup tomorrow" />

            <View style={styles.modalActions}>
              <TouchableOpacity style={[styles.modalBtn, styles.cancelBtn]} onPress={() => setModalVisible(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, styles.saveBtn]} onPress={handleRespond} disabled={submitting}>
                {submitting ? <ActivityIndicator color="#FFF" /> : <Text style={styles.saveBtnText}>Send Quote</Text>}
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
  title: { fontSize: 20, fontWeight: '700', color: '#1A365D', padding: 20, backgroundColor: '#FFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  list: { padding: 20 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 12, padding: 16, marginBottom: 16, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 5, elevation: 3 },
  reqName: { fontSize: 18, fontWeight: '700', color: '#1A365D' },
  reqCustomer: { fontSize: 12, color: '#A0AEC0', marginTop: 4 },
  reqDesc: { fontSize: 14, color: '#4A5568', marginTop: 8, padding: 8, backgroundColor: '#F7FAFC', borderRadius: 8 },
  respondBtn: { backgroundColor: '#007BFF', padding: 12, borderRadius: 8, alignItems: 'center', marginTop: 12 },
  respondBtnText: { color: '#FFF', fontWeight: '700' },
  emptyText: { textAlign: 'center', color: '#718096', marginTop: 40 },
  
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#FFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24 },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#1A365D', marginBottom: 20 },
  label: { fontSize: 14, fontWeight: '600', color: '#4A5568', marginBottom: 8 },
  input: { borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 8, padding: 12, fontSize: 16, marginBottom: 16 },
  modalActions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  modalBtn: { flex: 1, paddingVertical: 14, borderRadius: 10, alignItems: 'center', marginHorizontal: 5 },
  cancelBtn: { backgroundColor: '#EDF2F7' },
  saveBtn: { backgroundColor: '#38A169' },
  cancelBtnText: { color: '#4A5568', fontWeight: '600', fontSize: 16 },
  saveBtnText: { color: '#FFF', fontWeight: '700', fontSize: 16 },
});
