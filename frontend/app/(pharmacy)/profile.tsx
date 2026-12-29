import React, { useState, useEffect } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  TextInput, 
  TouchableOpacity, 
  ScrollView,
  Switch,
  Alert,
  ActivityIndicator,
  Platform
} from 'react-native';
import { useAuthStore } from '../../store/useAuthStore';
import { supabase } from '@backend/supabase';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import MapPicker from '../../components/MapPicker';
import { parsePostGISPoint } from '../../utils/location';
import Animated, { FadeInDown } from 'react-native-reanimated';

export default function PharmacyProfileScreen() {
  const { user, signOut } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [pharmacyName, setPharmacyName] = useState('');
  const [personName, setPersonName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [address, setAddress] = useState('');
  const [delivery, setDelivery] = useState(false);
  const [messaging, setMessaging] = useState<boolean | null>(null);
  const [saveError, setSaveError] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [locationCoords, setLocationCoords] = useState<{lat: number, lng: number} | null>(null);

  useEffect(() => {
    fetchProfile();
  }, [user]);

  const fetchProfile = async () => {
    if (!user) return;
    try {
      const { data, error } = await supabase
        .from('pharmacies')
        .select(`
          *,
          users (
            full_name,
            phone,
            avatar_url
          )
        `)
        .eq('user_id', user.id)
        .single();

      if (error) throw error;
      
      if (data) {
        setPharmacyName(data.name || '');
        setAddress(data.address || '');
        setDelivery(data.delivery_enabled === true);
        setMessaging(data.messaging_enabled ?? null);
        setLicenseNumber(data.license_number || '');
        // Extract nested user data
        if (data.users) {
          const userData = Array.isArray(data.users) ? data.users[0] : data.users;
          setPersonName(userData.full_name || '');
          setMobileNumber(userData.phone || '');
          if (userData.avatar_url) setAvatarUrl(userData.avatar_url);
        }
        
        // Parse PostGIS point
        const match = typeof data.location === 'string'
          ? data.location.match(/POINT\s*\(([^ ]+)\s+([^)]+)\)/i)
          : null;
        const point = typeof data.location === 'string' && /^[0-9a-f]{42,}$/i.test(data.location)
          ? parsePostGISPoint(data.location)
          : null;
        const [lng, lat] = match ? match.slice(1).map(Number)
          : data.location?.coordinates ?? [point?.longitude, point?.latitude];
        setLocationCoords(Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null);
      }
    } catch (error) {
      console.error('Error fetching profile:', error);
    } finally {
      setLoading(false);
    }
  };

  const requestCurrentLocation = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission denied', 'Allow location access to get your current coordinates.');
        return;
      }

      const location = await Location.getCurrentPositionAsync({});
      setLocationCoords({
        lat: location.coords.latitude,
        lng: location.coords.longitude
      });
    } catch (error) {
      console.error('Error getting location:', error);
      Alert.alert('Error', 'Could not fetch your current location.');
    }
  };

  const handleSave = async () => {
    if (!user) return;
    
    if (!pharmacyName || !personName || !mobileNumber) {
      Alert.alert('Missing Fields', 'Please fill in Pharmacy Name, Owner Name, and Mobile Number.');
      return;
    }

    setSaving(true);
    setSaveError('');
    try {
      let locationPoint = null;
      if (locationCoords) {
        locationPoint = `POINT(${locationCoords.lng} ${locationCoords.lat})`;
      }

      // Update pharmacies table
      const { error: pharmError } = await supabase
        .from('pharmacies')
        .update({
          name: pharmacyName,
          address,
          license_number: licenseNumber,
          delivery_enabled: delivery,
          ...(messaging !== null && { messaging_enabled: messaging }),
          location: locationPoint,
          updated_at: new Date().toISOString()
        })
        .eq('user_id', user.id).select('id').single();

      if (pharmError) throw pharmError;

      // Update users table
      const { error: userError } = await supabase
        .from('users')
        .update({
          full_name: personName,
          phone: mobileNumber,
          updated_at: new Date().toISOString()
        })
        .eq('id', user.id);
        
      if (userError) throw userError;

      Alert.alert('Success', 'Profile updated successfully!');
      setIsEditing(false);
    } catch (error: any) {
      setSaveError('Could not save profile. Check your connection and try again.');
      Alert.alert('Error', error.message);
    } finally {
      setSaving(false);
    }
  };

  const pickImage = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.5,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        uploadAvatar(result.assets[0].uri);
      }
    } catch (error) {
      console.error('Error picking image:', error);
      Alert.alert('Error', 'Failed to pick image');
    }
  };

  const uploadAvatar = async (uri: string) => {
    if (!user) return;
    setSaving(true);
    try {
      const response = await fetch(uri);
      const blob = await response.blob();
      
      const fileExt = uri.split('.').pop() || 'jpeg';
      const fileName = `${user.id}-${Math.random().toString(36).substring(7)}.${fileExt}`;
      const filePath = `avatars/${fileName}`; // bucket is 'avatars'

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(filePath, blob);

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('avatars')
        .getPublicUrl(filePath);

      const { error: updateError } = await supabase
        .from('users')
        .update({ avatar_url: publicUrl })
        .eq('id', user.id);

      if (updateError) throw updateError;

      setAvatarUrl(publicUrl);
    } catch (error: any) {
      console.error('Upload Error:', error);
      Alert.alert('Error', error.message || 'Failed to upload logo');
    } finally {
      setSaving(false);
    }
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
    fetchProfile(); // Revert to saved data
  };

  const handleLogout = async () => {
    if (Platform.OS === 'web') {
      if (window.confirm("Are you sure you want to log out?")) {
        await supabase.auth.signOut();
        signOut();
      }
      return;
    }

    Alert.alert(
      "Sign Out",
      "Are you sure you want to log out?",
      [
        { text: "Cancel", style: "cancel" },
        { 
          text: "Log Out", 
          style: "destructive",
          onPress: async () => {
            await supabase.auth.signOut();
            signOut();
          }
        }
      ]
    );
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#0066FF" />
      </View>
    );
  }

  const renderField = (label: string, value: string, setValue: any, placeholder: string, multiline = false, keyboardType = 'default') => (
    <View style={styles.inputGroup}>
      <Text style={styles.label}>{label}</Text>
      {!isEditing ? (
        <Text style={[styles.readOnlyText, !value && styles.placeholderText]}>
          {value || placeholder}
        </Text>
      ) : (
        <TextInput
          style={[styles.input, multiline && styles.textArea]}
          value={value}
          onChangeText={setValue}
          placeholder={placeholder}
          placeholderTextColor="#9CA3AF"
          multiline={multiline}
          numberOfLines={multiline ? 3 : 1}
          keyboardType={keyboardType as any}
        />
      )}
    </View>
  );

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer} keyboardShouldPersistTaps="handled">
      <Animated.View entering={FadeInDown.delay(100).springify()} style={styles.headerCard}>
        <View style={styles.avatarContainer}>
          {avatarUrl ? (
            <Image 
              source={{ uri: avatarUrl }} 
              style={{ width: '100%', height: '100%', borderRadius: 40 }} 
              contentFit="cover" 
            />
          ) : (
            <Text style={styles.avatarText}>
              {pharmacyName ? pharmacyName.charAt(0).toUpperCase() : 'P'}
            </Text>
          )}
          {isEditing && (
            <TouchableOpacity style={styles.avatarEditBtn} onPress={pickImage}>
              <Ionicons name="camera" size={16} color="#FFF" />
            </TouchableOpacity>
          )}
        </View>
        <Text style={styles.pharmacyName}>{pharmacyName || 'Your Pharmacy'}</Text>
        <Text style={styles.statusText}>Approved Pharmacy</Text>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(200).springify()} style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.sectionTitle}>Business Details</Text>
          {!isEditing ? (
            <TouchableOpacity onPress={() => setIsEditing(true)} style={styles.editIconBtn}>
              <Ionicons name="pencil" size={18} color="#0066FF" />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity onPress={handleCancelEdit}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          )}
        </View>
        
        {renderField('Pharmacy Name', pharmacyName, setPharmacyName, 'e.g. City Care Pharmacy')}
        {renderField('Owner / Contact Person', personName, setPersonName, 'e.g. John Doe')}
        {renderField('Mobile Number', mobileNumber, setMobileNumber, 'e.g. 0771234567', false, 'phone-pad')}
        {renderField('License / Registration Number', licenseNumber, setLicenseNumber, 'e.g. PHARM-12345')}
        {renderField('Street Address', address, setAddress, 'Full physical address', true)}
        <View style={styles.locationHeader}>
          <Text style={styles.label}>Home delivery</Text>
          {isEditing ? (
            <Switch accessibilityLabel="Offer home delivery" value={delivery} onValueChange={setDelivery} disabled={saving} />
          ) : <Text style={styles.readOnlyText}>{delivery ? 'Available' : 'Unavailable'}</Text>}
        </View>
        <View style={styles.locationHeader}>
          <Text style={styles.label}>Customer messaging</Text>
          {messaging === null ? <Text>Setup required</Text> : isEditing ? (
            <Switch accessibilityLabel="Customer messaging" value={messaging} onValueChange={setMessaging} disabled={saving} />
          ) : <Text style={styles.readOnlyText}>{messaging ? 'On' : 'Off'}</Text>}
        </View>
        {!!saveError && <Text style={{ color: '#B91C1C' }}>{saveError}</Text>}
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(300).springify()} style={styles.card}>
        <View style={styles.locationHeader}>
          <Text style={styles.sectionTitle}>Map Location</Text>
          {isEditing && (
            <TouchableOpacity style={styles.gpsButton} onPress={requestCurrentLocation}>
              <Ionicons name="locate" size={16} color="#0066FF" />
              <Text style={styles.gpsButtonText}>Use Current Location</Text>
            </TouchableOpacity>
          )}
        </View>
        
        {isEditing && (
          <Text style={styles.labelHelp}>
            Tap on the map to drop a pin on your pharmacy's exact location. Customers will use this to find you.
          </Text>
        )}

        <View style={styles.mapContainer} pointerEvents={saving ? 'none' : 'auto'}>
          <MapPicker 
            initialLocation={locationCoords || undefined} 
            onLocationSelect={(coords) => {
              setLocationCoords(coords);
              setIsEditing(true);
            }}
          />
        </View>

        {locationCoords && (
          <Text style={styles.coordsText}>
            Selected: {locationCoords.lat.toFixed(6)}, {locationCoords.lng.toFixed(6)}
          </Text>
        )}
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(400).springify()} style={styles.actionContainer}>
        {isEditing && (
          <TouchableOpacity 
            style={[styles.saveButton, saving && styles.saveButtonDisabled]}
            onPress={handleSave}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator color="white" />
            ) : (
              <Text style={styles.saveButtonText}>Save Profile</Text>
            )}
          </TouchableOpacity>
        )}
        <TouchableOpacity style={styles.signOutButton} onPress={handleLogout}>
          <Ionicons name="log-out-outline" size={20} color="#EF4444" />
          <Text style={styles.signOutText}>Sign Out</Text>
        </TouchableOpacity>
      </Animated.View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F3F4F6',
  },
  contentContainer: {
    padding: 16,
    paddingBottom: 120,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerCard: {
    backgroundColor: 'white',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  avatarContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#0066FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  avatarText: {
    color: 'white',
    fontSize: 32,
    fontWeight: 'bold',
  },
  pharmacyName: {
    fontSize: 20,
    fontWeight: '700',
    color: '#111827',
  },
  statusText: {
    fontSize: 14,
    color: '#10B981',
    fontWeight: '500',
    marginTop: 4,
  },
  card: {
    backgroundColor: 'white',
    borderRadius: 20,
    padding: 20,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#111827',
  },
  editIconBtn: {
    padding: 8,
    backgroundColor: '#F3F4F6',
    borderRadius: 8,
  },
  cancelText: {
    color: '#EF4444',
    fontWeight: '600',
    fontSize: 14,
    padding: 8,
  },
  readOnlyText: {
    fontSize: 16,
    color: '#111827',
    paddingVertical: 8,
  },
  placeholderText: {
    color: '#9CA3AF',
    fontStyle: 'italic',
  },
  avatarEditBtn: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    backgroundColor: '#111827',
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#FFF',
  },
  locationHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  gpsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  gpsButtonText: {
    color: '#0066FF',
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 4,
  },
  label: {
    fontSize: 14,
    fontWeight: '500',
    color: '#4B5563',
    marginBottom: 4,
  },
  labelHelp: {
    fontSize: 13,
    color: '#6B7280',
    marginBottom: 16,
  },
  inputGroup: {
    marginBottom: 16,
  },
  input: {
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 12,
    padding: 12,
    fontSize: 16,
    color: '#111827',
  },
  textArea: {
    height: 80,
    textAlignVertical: 'top',
  },
  mapContainer: {
    height: 250,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  coordsText: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 8,
    textAlign: 'center',
  },
  actionContainer: {
    marginTop: 8,
  },
  saveButton: {
    backgroundColor: '#0066FF',
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
    marginBottom: 16,
  },
  saveButtonDisabled: {
    opacity: 0.7,
  },
  saveButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  signOutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    backgroundColor: '#FEF2F2',
    borderRadius: 16,
  },
  signOutText: {
    color: '#EF4444',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  }
});
