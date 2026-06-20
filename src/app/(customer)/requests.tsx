import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, Alert, Modal, TextInput } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { supabase } from '../../services/supabase';
import { useAuthStore } from '../../store/useAuthStore';

export default function CustomerRequests() {
  const { user } = useAuthStore();
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Modal State
  const [modalVisible, setModalVisible] = useState(false);
  const [medicineName, setMedicineName] = useState('');
  const [description, setDescription] = useState('');
  const [prescriptionUrl, setPrescriptionUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) fetchRequests();
  }, [user]);

  const fetchRequests = async () => {
    try {
      const { data, error } = await supabase
        .from('medicine_requests')
        .select(`
          *,
          request_responses ( id, price, notes, pharmacies ( name ) )
        `)
        .eq('customer_id', user!.id)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setRequests(data || []);
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const handleUploadPrescription = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.7,
    });

    if (!result.canceled) {
      // In a real app, upload the asset uri to Supabase Storage here.
      // For this implementation, we will mock the URL unless the bucket exists.
      Alert.alert('Simulated Upload', 'Prescription image selected successfully.');
      setPrescriptionUrl(result.assets[0].uri);
    }
  };

  const handleSubmitRequest = async () => {
    if (!medicineName && !prescriptionUrl) {
      Alert.alert('Error', 'Please provide a medicine name or upload a prescription.');
      return;
    }

    setSubmitting(true);
    try {
      let prescId = null;

      // If there's an image, we should upload it. For now, we simulate.
      if (prescriptionUrl) {
        const { data: prescData, error: prescErr } = await supabase
          .from('prescriptions')
          .insert({
            customer_id: user!.id,
            file_url: prescriptionUrl,
            status: 'pending'
          })
          .select()
          .single();
          
        if (prescErr) throw prescErr;
        prescId = prescData.id;
      }

      const { error } = await supabase
        .from('medicine_requests')
        .insert({
          customer_id: user!.id,
          medicine_name: medicineName || 'Prescription Upload',
          description,
          prescription_id: prescId,
          status: 'open'
        });

      if (error) throw error;

      Alert.alert('Success', 'Request broadcasted to nearby pharmacies.');
      setModalVisible(false);
      setMedicineName('');
      setDescription('');
      setPrescriptionUrl(null);
      fetchRequests();
    } catch (error: any) {
      Alert.alert('Error', error.message);
    } finally {
      setSubmitting(false);
    }
  };

  const renderRequest = ({ item }: { item: any }) => (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.reqName}>{item.medicine_name}</Text>
        <View style={[styles.badge, item.status === 'open' ? styles.badgeOpen : styles.badgeClosed]}>
          <Text style={styles.badgeText}>{item.status.toUpperCase()}</Text>
        </View>
      </View>
      {item.description ? <Text style={styles.reqDesc}>{item.description}</Text> : null}
      
      {item.request_responses && item.request_responses.length > 0 && (
        <View style={styles.responsesContainer}>
          <Text style={styles.responsesTitle}>Pharmacy Responses:</Text>
          {item.request_responses.map((resp: any) => (
            <View key={resp.id} style={styles.responseItem}>
              <Text style={styles.respPharmacy}>{resp.pharmacies.name}</Text>
              <Text style={styles.respDetails}>Rs. {resp.price} - {resp.notes}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>My Requests</Text>
        <TouchableOpacity style={styles.addBtn} onPress={() => setModalVisible(true)}>
          <MaterialCommunityIcons name="plus" size={24} color="#FFF" />
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#007BFF" style={{ marginTop: 40 }} />
      ) : requests.length === 0 ? (
        <Text style={styles.emptyText}>No requests made yet.</Text>
      ) : (
        <FlatList
          data={requests}
          keyExtractor={(item) => item.id}
          renderItem={renderRequest}
          contentContainerStyle={styles.list}
        />
      )}

      {/* New Request Modal */}
      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Request Medicine</Text>
            
            <Text style={styles.label}>Medicine Name (if known)</Text>
            <TextInput style={styles.input} value={medicineName} onChangeText={setMedicineName} placeholder="e.g. Amoxicillin 500mg" />
            
            <Text style={styles.label}>Additional Details</Text>
            <TextInput style={styles.input} value={description} onChangeText={setDescription} placeholder="Quantity needed, brand preference..." multiline />
            
            <Text style={styles.label}>Or Upload Prescription</Text>
            <TouchableOpacity style={styles.uploadBtn} onPress={handleUploadPrescription}>
              <MaterialCommunityIcons name="camera" size={24} color="#007BFF" />
              <Text style={styles.uploadBtnText}>{prescriptionUrl ? 'Image Selected' : 'Tap to Upload'}</Text>
            </TouchableOpacity>

            <View style={styles.modalActions}>
              <TouchableOpacity style={[styles.modalBtn, styles.cancelBtn]} onPress={() => setModalVisible(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, styles.saveBtn]} onPress={handleSubmitRequest} disabled={submitting}>
                {submitting ? <ActivityIndicator color="#FFF" /> : <Text style={styles.saveBtnText}>Submit</Text>}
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
    backgroundColor: '#007BFF',
    padding: 8,
    borderRadius: 8,
  },
  list: { padding: 20 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 3,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  reqName: { fontSize: 18, fontWeight: '700', color: '#1A365D' },
  badge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12 },
  badgeOpen: { backgroundColor: '#EBF8FF' },
  badgeClosed: { backgroundColor: '#E2E8F0' },
  badgeText: { fontSize: 10, fontWeight: '700', color: '#007BFF' },
  reqDesc: { fontSize: 14, color: '#718096', marginTop: 8 },
  emptyText: { textAlign: 'center', color: '#718096', marginTop: 40 },
  
  responsesContainer: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  responsesTitle: { fontSize: 12, fontWeight: '600', color: '#A0AEC0', marginBottom: 8, textTransform: 'uppercase' },
  responseItem: { backgroundColor: '#F7FAFC', padding: 12, borderRadius: 8, marginBottom: 8 },
  respPharmacy: { fontSize: 14, fontWeight: '600', color: '#2D3748' },
  respDetails: { fontSize: 14, color: '#4A5568', marginTop: 4 },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#FFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24 },
  modalTitle: { fontSize: 20, fontWeight: '700', color: '#1A365D', marginBottom: 20 },
  label: { fontSize: 14, fontWeight: '600', color: '#4A5568', marginBottom: 8 },
  input: { borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 8, padding: 12, fontSize: 16, marginBottom: 16 },
  uploadBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#EBF8FF', padding: 16, borderRadius: 8, borderStyle: 'dashed', borderWidth: 1, borderColor: '#007BFF', marginBottom: 20 },
  uploadBtnText: { color: '#007BFF', fontWeight: '600', marginLeft: 8 },
  modalActions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  modalBtn: { flex: 1, paddingVertical: 14, borderRadius: 10, alignItems: 'center', marginHorizontal: 5 },
  cancelBtn: { backgroundColor: '#EDF2F7' },
  saveBtn: { backgroundColor: '#007BFF' },
  cancelBtnText: { color: '#4A5568', fontWeight: '600', fontSize: 16 },
  saveBtnText: { color: '#FFF', fontWeight: '700', fontSize: 16 },
});
