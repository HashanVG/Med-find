import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, Alert, Modal, TextInput } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { supabase } from '../../services/supabase';
import { useAuthStore } from '../../store/useAuthStore';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';

export default function CustomerRequests() {
  const { user } = useAuthStore();
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const params = useLocalSearchParams();

  // Modal State
  const [modalVisible, setModalVisible] = useState(false);
  const [medicineName, setMedicineName] = useState('');
  const [description, setDescription] = useState('');
  const [prescriptionUrl, setPrescriptionUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) fetchRequests();
  }, [user]);

  useEffect(() => {
    if (params.prefillMedicine) {
      setMedicineName(params.prefillMedicine as string);
      setModalVisible(true);
    }
  }, [params.prefillMedicine]);

  const fetchRequests = async () => {
    try {
      const { data, error } = await supabase
        .from('medicine_requests')
        .select(`
          *,
          messages ( sender_id, users!messages_sender_id_fkey(full_name, avatar_url) )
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
          status: 'pending'
        });

      if (error) throw error;

      Alert.alert('Success', 'Order sent to nearby pharmacies!');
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

  const renderRequest = ({ item }: { item: any }) => {
    const pharmacyChats = new Map();
    if (item.messages) {
      item.messages.forEach((msg: any) => {
        if (msg.sender_id !== user!.id) {
          if (!pharmacyChats.has(msg.sender_id)) {
            pharmacyChats.set(msg.sender_id, { 
              id: msg.sender_id, 
              name: msg.users?.full_name || 'Pharmacy',
              avatar: msg.users?.avatar_url
            });
          }
        }
      });
    }
    const chatList = Array.from(pharmacyChats.values());

    return (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.reqName}>{item.medicine_name || 'Prescription Upload'}</Text>
          <View style={[styles.badge, item.status === 'pending' ? styles.badgeOpen : styles.badgeClosed]}>
            <Text style={styles.badgeText}>{item.status.toUpperCase()}</Text>
          </View>
        </View>
        {item.description ? <Text style={styles.reqDesc}>{item.description}</Text> : null}
        
        <View style={styles.responsesContainer}>
          <Text style={styles.responsesTitle}>
            {chatList.length > 0 ? 'Messages from Pharmacies:' : 'Waiting for pharmacies to reply...'}
          </Text>
          
          {chatList.map((chat: any) => (
            <TouchableOpacity 
              key={chat.id} 
              style={styles.chatButton}
              onPress={() => router.push(`/(customer)/chat?requestId=${item.id}&pharmacyId=${chat.id}&pharmacyName=${chat.name}`)}
            >
              <View style={styles.chatAvatarContainer}>
                {chat.avatar ? (
                   <Image source={{uri: chat.avatar}} style={styles.chatAvatar} contentFit="cover" />
                ) : (
                   <MaterialCommunityIcons name="storefront" size={24} color="#0066FF" />
                )}
              </View>
              <View style={{flex: 1}}>
                <Text style={styles.chatPharmacyName}>{chat.name}</Text>
                <Text style={styles.chatSubText}>Tap to open chat</Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={24} color="#CBD5E1" />
            </TouchableOpacity>
          ))}
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>My Orders</Text>
        <TouchableOpacity style={styles.addBtn} onPress={() => setModalVisible(true)}>
          <MaterialCommunityIcons name="plus" size={24} color="#FFF" />
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#0066FF" style={{ marginTop: 40 }} />
      ) : requests.length === 0 ? (
        <View style={styles.emptyContainer}>
          <MaterialCommunityIcons name="basket-outline" size={64} color="#CBD5E1" />
          <Text style={styles.emptyText}>You have no active orders.</Text>
        </View>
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
            <Text style={styles.modalTitle}>Place New Order</Text>
            
            <Text style={styles.label}>Medicine Name (if known)</Text>
            <TextInput style={styles.input} value={medicineName} onChangeText={setMedicineName} placeholder="e.g. Amoxicillin 500mg" />
            
            <Text style={styles.label}>Additional Details</Text>
            <TextInput style={styles.input} value={description} onChangeText={setDescription} placeholder="Quantity needed, brand preference..." multiline />
            
            <Text style={styles.label}>Or Upload Prescription</Text>
            <TouchableOpacity style={styles.uploadBtn} onPress={handleUploadPrescription}>
              <MaterialCommunityIcons name="camera" size={24} color="#0066FF" />
              <Text style={styles.uploadBtnText}>{prescriptionUrl ? 'Image Selected' : 'Tap to Upload'}</Text>
            </TouchableOpacity>

            <View style={styles.modalActions}>
              <TouchableOpacity style={[styles.modalBtn, styles.cancelBtn]} onPress={() => setModalVisible(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, styles.saveBtn]} onPress={handleSubmitRequest} disabled={submitting}>
                {submitting ? <ActivityIndicator color="#FFF" /> : <Text style={styles.saveBtnText}>Submit Order</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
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
    padding: 20,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  title: { fontSize: 24, fontWeight: '800', color: '#0F172A' },
  addBtn: {
    backgroundColor: '#0066FF',
    padding: 8,
    borderRadius: 12,
  },
  list: { padding: 16 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#64748B',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  reqName: { fontSize: 18, fontWeight: '700', color: '#0F172A' },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  badgeOpen: { backgroundColor: '#EFF6FF' },
  badgeClosed: { backgroundColor: '#F1F5F9' },
  badgeText: { fontSize: 11, fontWeight: '700', color: '#0066FF' },
  reqDesc: { fontSize: 14, color: '#475569', marginTop: 8 },
  emptyContainer: { alignItems: 'center', marginTop: 80 },
  emptyText: { textAlign: 'center', color: '#64748B', marginTop: 16, fontSize: 16, fontWeight: '500' },
  
  responsesContainer: { marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  responsesTitle: { fontSize: 13, fontWeight: '600', color: '#94A3B8', marginBottom: 12, textTransform: 'uppercase' },
  chatButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F8FAFC', padding: 12, borderRadius: 12, marginBottom: 8 },
  chatAvatarContainer: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#EFF6FF', justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  chatAvatar: { width: 40, height: 40, borderRadius: 20 },
  chatPharmacyName: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  chatSubText: { fontSize: 13, color: '#64748B' },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#FFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24 },
  modalTitle: { fontSize: 20, fontWeight: '700', color: '#0F172A', marginBottom: 20 },
  label: { fontSize: 14, fontWeight: '600', color: '#475569', marginBottom: 8 },
  input: { borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12, padding: 14, fontSize: 16, marginBottom: 16, backgroundColor: '#F8FAFC' },
  uploadBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#EFF6FF', padding: 16, borderRadius: 12, borderStyle: 'dashed', borderWidth: 1, borderColor: '#0066FF', marginBottom: 24 },
  uploadBtnText: { color: '#0066FF', fontWeight: '600', marginLeft: 8 },
  modalActions: { flexDirection: 'row', justifyContent: 'space-between' },
  modalBtn: { flex: 1, paddingVertical: 16, borderRadius: 12, alignItems: 'center', marginHorizontal: 6 },
  cancelBtn: { backgroundColor: '#F1F5F9' },
  saveBtn: { backgroundColor: '#0066FF' },
  cancelBtnText: { color: '#475569', fontWeight: '700', fontSize: 16 },
  saveBtnText: { color: '#FFF', fontWeight: '700', fontSize: 16 },
});
