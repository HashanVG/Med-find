import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, Alert, TextInput } from 'react-native';
import { supabase } from '../../services/supabase';

export default function AdminMedicines() {
  const [medicines, setMedicines] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Form
  const [name, setName] = useState('');
  const [genericName, setGenericName] = useState('');
  const [description, setDescription] = useState('');
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    fetchMedicines();
  }, []);

  const fetchMedicines = async () => {
    try {
      const { data, error } = await supabase
        .from('medicines')
        .select('*')
        .order('name', { ascending: true });

      if (error) throw error;
      setMedicines(data || []);
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const handleAddMedicine = async () => {
    if (!name || !genericName) {
      Alert.alert('Error', 'Name and generic name are required.');
      return;
    }

    setAdding(true);
    try {
      const { data, error } = await supabase
        .from('medicines')
        .insert({ name, generic_name: genericName, description })
        .select()
        .single();

      if (error) throw error;
      
      setMedicines(prev => [data, ...prev].sort((a, b) => a.name.localeCompare(b.name)));
      setName('');
      setGenericName('');
      setDescription('');
      Alert.alert('Success', 'Medicine added to master list.');
    } catch (error: any) {
      Alert.alert('Error', error.message);
    } finally {
      setAdding(false);
    }
  };

  const renderMedicine = ({ item }: { item: any }) => (
    <View style={styles.card}>
      <Text style={styles.medicineName}>{item.name}</Text>
      <Text style={styles.medicineGeneric}>{item.generic_name}</Text>
      {item.description ? <Text style={styles.medicineDesc}>{item.description}</Text> : null}
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.formContainer}>
        <Text style={styles.sectionTitle}>Add New Medicine</Text>
        <TextInput style={styles.input} placeholder="Brand Name (e.g. Panadol)" value={name} onChangeText={setName} />
        <TextInput style={styles.input} placeholder="Generic Name (e.g. Paracetamol)" value={genericName} onChangeText={setGenericName} />
        <TextInput style={styles.input} placeholder="Description (Optional)" value={description} onChangeText={setDescription} />
        <TouchableOpacity style={styles.addButton} onPress={handleAddMedicine} disabled={adding}>
          {adding ? <ActivityIndicator color="#fff" /> : <Text style={styles.addButtonText}>Add to Master List</Text>}
        </TouchableOpacity>
      </View>

      <Text style={styles.sectionTitle}>Master Medicine List ({medicines.length})</Text>

      {loading ? (
        <ActivityIndicator size="large" color="#007BFF" style={{ marginTop: 20 }} />
      ) : (
        <FlatList
          data={medicines}
          keyExtractor={(item) => item.id}
          renderItem={renderMedicine}
          contentContainerStyle={styles.list}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F4F7FB',
  },
  formContainer: {
    backgroundColor: '#FFFFFF',
    padding: 20,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 3,
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1A365D',
    marginBottom: 12,
  },
  input: {
    backgroundColor: '#F7FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
    fontSize: 14,
  },
  addButton: {
    backgroundColor: '#007BFF',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  addButtonText: {
    color: '#FFF',
    fontWeight: '700',
    fontSize: 16,
  },
  list: {
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  card: {
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderRadius: 12,
    marginBottom: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  medicineName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#2D3748',
  },
  medicineGeneric: {
    fontSize: 14,
    color: '#718096',
    marginTop: 2,
  },
  medicineDesc: {
    fontSize: 12,
    color: '#A0AEC0',
    marginTop: 6,
  },
});
