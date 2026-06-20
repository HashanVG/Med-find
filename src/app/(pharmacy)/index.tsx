import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ActivityIndicator, Alert, ScrollView } from 'react-native';
import { supabase } from '../../services/supabase';
import { useAuthStore } from '../../store/useAuthStore';

export default function PharmacyHome() {
  const { user } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [pharmacyData, setPharmacyData] = useState<any>(null);

  // Form State
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [license, setLicense] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchPharmacyProfile();
  }, []);

  const fetchPharmacyProfile = async () => {
    if (!user) return;
    try {
      const { data, error } = await supabase
        .from('pharmacies')
        .select('*')
        .eq('user_id', user.id)
        .single();

      if (data) {
        setPharmacyData(data);
      }
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const handleSetupPharmacy = async () => {
    if (!name || !address || !license) {
      Alert.alert('Error', 'Please fill in all fields');
      return;
    }

    setSubmitting(true);
    try {
      const { data, error } = await supabase
        .from('pharmacies')
        .insert({
          user_id: user?.id,
          name,
          address,
          license_number: license,
          // Placeholder location for now (e.g. Colombo)
          location: 'POINT(79.8612 6.9271)'
        })
        .select()
        .single();

      if (error) throw error;
      
      setPharmacyData(data);
      Alert.alert('Success', 'Pharmacy registered successfully! Waiting for admin approval.');
    } catch (error: any) {
      Alert.alert('Registration Failed', error.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#007BFF" />
      </View>
    );
  }

  if (!pharmacyData) {
    return (
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.card}>
          <Text style={styles.title}>Setup Your Pharmacy</Text>
          <Text style={styles.subtitle}>Please provide your business details to continue.</Text>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Pharmacy Name</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. City Care Pharmacy"
              value={name}
              onChangeText={setName}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Address</Text>
            <TextInput
              style={styles.input}
              placeholder="Full physical address"
              value={address}
              onChangeText={setAddress}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>License Number</Text>
            <TextInput
              style={styles.input}
              placeholder="Medical License Number"
              value={license}
              onChangeText={setLicense}
            />
          </View>

          <TouchableOpacity 
            style={styles.button} 
            onPress={handleSetupPharmacy}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.buttonText}>Submit for Approval</Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    );
  }

  if (!pharmacyData.is_approved) {
    return (
      <View style={styles.center}>
        <Text style={styles.pendingTitle}>Approval Pending</Text>
        <Text style={styles.pendingText}>Your pharmacy registration is currently being reviewed by an administrator. You will gain access to the dashboard once approved.</Text>
      </View>
    );
  }

  return (
    <View style={styles.dashboardContainer}>
      <Text style={styles.title}>Dashboard</Text>
      <View style={styles.statsGrid}>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>0</Text>
          <Text style={styles.statLabel}>Active Orders</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>0</Text>
          <Text style={styles.statLabel}>Low Stock Items</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: 20,
    backgroundColor: '#F4F7FB',
    justifyContent: 'center',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F4F7FB',
    padding: 24,
  },
  dashboardContainer: {
    flex: 1,
    padding: 20,
    backgroundColor: '#F4F7FB',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 4,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: '#1A365D',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: '#718096',
    marginBottom: 24,
  },
  inputGroup: {
    marginBottom: 16,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2D3748',
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#F7FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    padding: 12,
    fontSize: 16,
  },
  button: {
    backgroundColor: '#007BFF',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  pendingTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#D69E2E',
    marginBottom: 12,
  },
  pendingText: {
    fontSize: 16,
    color: '#4A5568',
    textAlign: 'center',
    lineHeight: 24,
  },
  statsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 20,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    padding: 20,
    borderRadius: 12,
    marginHorizontal: 5,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  statValue: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#007BFF',
  },
  statLabel: {
    fontSize: 12,
    color: '#718096',
    marginTop: 4,
  },
});
