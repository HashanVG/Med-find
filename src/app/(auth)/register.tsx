import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
  ScrollView,
  Image,
  Keyboard,
} from 'react-native';
import Animated, { 
  FadeInDown, 
  FadeOutUp, 
  LinearTransition,
  FadeIn
} from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { supabase } from '../../services/supabase';
import { useAuthStore } from '../../store/useAuthStore';

export default function RegisterScreen() {
  // General State
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRoleState] = useState<'customer' | 'pharmacy'>('customer');
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const setGlobalRole = useAuthStore(state => state.setRole);

  // Customer specific
  const [phoneNumber, setPhoneNumber] = useState('');

  // Pharmacy specific
  const [pharmacyName, setPharmacyName] = useState('');
  const [ownerNic, setOwnerNic] = useState('');
  const [licenseUri, setLicenseUri] = useState<string | null>(null);

  const renderCriterion = (label: string, isValid: boolean) => (
    <View style={styles.criterionRow}>
      <MaterialCommunityIcons 
        name={isValid ? "check-circle" : "checkbox-blank-circle-outline"} 
        size={16} 
        color={isValid ? "#38A169" : "#A0AEC0"} 
      />
      <Text style={[styles.criterionText, isValid && styles.criterionTextValid]}>
        {label}
      </Text>
    </View>
  );

  const pickImage = async () => {
    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.8,
    });

    if (!result.canceled && result.assets && result.assets.length > 0) {
      const asset = result.assets[0];
      
      // Client-side size check (if provided by the OS)
      if (asset.fileSize && asset.fileSize > 10 * 1024 * 1024) {
        Alert.alert('File Too Large', 'The license photo must be less than 10MB.');
        return;
      }
      
      setLicenseUri(asset.uri);
    }
  };

  const uploadLicense = async (uri: string): Promise<string | null> => {
    try {
      const response = await fetch(uri);
      const blob = await response.blob();
      
      // Fallback size check from the actual blob
      if (blob.size > 10 * 1024 * 1024) {
        Alert.alert('File Too Large', 'The license photo must be less than 10MB.');
        return null;
      }

      const ext = uri.substring(uri.lastIndexOf('.') + 1) || 'jpg';
      const fileName = `license_${Date.now()}.${ext}`;

      const { data, error } = await supabase.storage
        .from('licenses')
        .upload(fileName, blob);

      if (error) throw error;
      
      const { data: publicData } = supabase.storage
        .from('licenses')
        .getPublicUrl(fileName);
        
      return publicData.publicUrl;
    } catch (e) {
      console.error('Upload Error:', e);
      return null;
    }
  };

  const handleRegister = async () => {
    // 1. Basic validation
    if (!fullName || !email || !password || !confirmPassword) {
      Alert.alert('Error', 'Please fill in all general required fields');
      return;
    }

    if (password !== confirmPassword) {
      Alert.alert('Error', 'Passwords do not match.');
      return;
    }

    if (role === 'customer' && !phoneNumber) {
      Alert.alert('Error', 'Phone number is required for customers');
      return;
    }

    if (role === 'pharmacy') {
      if (!pharmacyName || !ownerNic || !phoneNumber || !licenseUri) {
        Alert.alert('Error', 'Please fill in all Pharmacy required fields including the license photo');
        return;
      }
    }

    // Strict Password Validation
    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
    if (!passwordRegex.test(password)) {
      Alert.alert(
        'Weak Password', 
        'Password must be at least 8 characters long and include lowercase, uppercase, numbers, and symbols.'
      );
      return;
    }

    setLoading(true);

    // Upload image first if pharmacy
    let finalLicenseUrl = null;
    if (role === 'pharmacy' && licenseUri) {
      finalLicenseUrl = await uploadLicense(licenseUri);
      if (!finalLicenseUrl) {
        Alert.alert('Upload Failed', 'Failed to upload the pharmacy license photo. Please try again.');
        setLoading(false);
        return;
      }
    }

    // 2. Create the user in Supabase Auth
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
    });

    if (error) {
      Alert.alert('Registration Failed', error.message);
      setLoading(false);
      return;
    }

    // 3. Add extra user metadata into public.users table
    if (data.user) {
      const { error: insertError } = await supabase
        .from('users')
        .insert({
          id: data.user.id,
          full_name: fullName,
          role: role,
          phone: phoneNumber || null,
        });

      if (insertError) {
        console.error('Error creating user record:', insertError);
        Alert.alert('Error', 'Failed to save user profile');
      } else {
        // Success! Set the global role to trigger navigation in _layout.tsx
        // Only if a session is immediately available (email confirmation disabled)
        if (data.session) {
          setGlobalRole(role);
        } else {
          Alert.alert('Success', 'Please check your email to confirm your registration.');
          router.replace('/(auth)/login');
        }
      }

      // 4. Create Pharmacy record if role is pharmacy
      if (role === 'pharmacy' && !insertError) {
        const { error: pharmacyError } = await supabase
          .from('pharmacies')
          .insert({
            user_id: data.user.id,
            name: pharmacyName,
            owner_nic: ownerNic,
            license_file_url: finalLicenseUrl,
          });

        if (pharmacyError) {
          console.error('Error creating pharmacy record:', pharmacyError);
          Alert.alert('Error', 'Failed to save pharmacy details');
        }
      }
    }
    
    setLoading(false);
  };

  const passwordStrength = [
    password.length >= 8,
    /[A-Z]/.test(password),
    /[a-z]/.test(password),
    /\d/.test(password),
    /[@$!%*?&]/.test(password)
  ].filter(Boolean).length;
  
  const strengthColor = passwordStrength <= 2 ? '#E53E3E' : passwordStrength <= 4 ? '#DD6B20' : '#38A169';
  const strengthText = passwordStrength === 0 ? '' : passwordStrength <= 2 ? 'Weak' : passwordStrength <= 4 ? 'Good' : 'Strong';

  return (
    <KeyboardAvoidingView 
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView 
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Text style={styles.title}>Create Account</Text>
          <Text style={styles.subtitle}>Join Medi Finder today.</Text>
        </View>

        <Animated.View layout={LinearTransition.springify().damping(14)} style={styles.formContainer}>
          
          <View style={styles.roleSelector}>
            <Animated.View 
              layout={LinearTransition.springify().damping(14).stiffness(120)} 
              style={[
                styles.activeIndicator, 
                { left: role === 'customer' ? 4 : '51%' }
              ]} 
            />
            <TouchableOpacity 
              style={styles.roleButton}
              onPress={() => {
                Keyboard.dismiss();
                setRoleState('customer');
              }}
            >
              <Text style={[styles.roleText, role === 'customer' && styles.roleTextActive]}>Customer</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={styles.roleButton}
              onPress={() => {
                Keyboard.dismiss();
                setRoleState('pharmacy');
              }}
            >
              <Text style={[styles.roleText, role === 'pharmacy' && styles.roleTextActive]}>Pharmacy</Text>
            </TouchableOpacity>
          </View>

          {/* SHARED OR DYNAMIC FIELDS */}
          <Animated.View layout={LinearTransition.springify().damping(14)} style={styles.inputGroup}>
            <Text style={styles.label}>{role === 'pharmacy' ? "Owner's Full Name" : "Full Name"}</Text>
            <TextInput
              style={styles.input}
              placeholder="Enter full name"
              placeholderTextColor="#A0AEC0"
              value={fullName}
              onChangeText={setFullName}
            />
          </Animated.View>

          <Animated.View layout={LinearTransition.springify().damping(14)} style={styles.inputGroup}>
            <Text style={styles.label}>{role === 'pharmacy' ? "Pharmacy Number" : "Phone Number"}</Text>
            <TextInput
              style={styles.input}
              placeholder="+9471049xxxx"
              placeholderTextColor="#A0AEC0"
              value={phoneNumber}
              onChangeText={setPhoneNumber}
              keyboardType="phone-pad"
            />
          </Animated.View>

          {/* PHARMACY SPECIFIC FIELDS */}
          {role === 'pharmacy' && (
            <Animated.View 
              entering={FadeInDown.springify().damping(14).mass(0.9)} 
              exiting={FadeOutUp.duration(200)}
              style={styles.pharmacySection}
            >
              <View style={styles.inputGroup}>
                <Text style={styles.label}>Pharmacy Name</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. City Care Pharmacy"
                  placeholderTextColor="#A0AEC0"
                  value={pharmacyName}
                  onChangeText={setPharmacyName}
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.label}>Owner's NIC Number</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Enter NIC Number"
                  placeholderTextColor="#A0AEC0"
                  value={ownerNic}
                  onChangeText={setOwnerNic}
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.label}>Pharmacy License Photo</Text>
                <TouchableOpacity style={styles.imagePickerButton} onPress={pickImage}>
                  {licenseUri ? (
                    <Image source={{ uri: licenseUri }} style={styles.licenseImage} />
                  ) : (
                    <View style={styles.imagePlaceholder}>
                      <MaterialCommunityIcons name="camera-plus" size={32} color="#007BFF" />
                      <Text style={styles.imagePlaceholderText}>Upload License Image</Text>
                    </View>
                  )}
                </TouchableOpacity>
              </View>
            </Animated.View>
          )}

          <Animated.View layout={LinearTransition.springify().damping(14)} style={styles.inputGroup}>
            <Text style={styles.label}>Email Address</Text>
            <TextInput
              style={styles.input}
              placeholder="helloworld@gmail.com"
              placeholderTextColor="#A0AEC0"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
            />
          </Animated.View>

          <Animated.View layout={LinearTransition.springify().damping(14)} style={styles.inputGroup}>
            <Text style={styles.label}>Password</Text>
            <TextInput
              style={styles.input}
              placeholder="Create a password"
              placeholderTextColor="#A0AEC0"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
            />
            {password.length > 0 && (
              <View style={styles.passwordCriteriaContainer}>
                <View style={styles.strengthHeader}>
                  <Text style={styles.strengthLabel}>Password Strength:</Text>
                  <Text style={[styles.strengthText, { color: strengthColor }]}>{strengthText}</Text>
                </View>
                <View style={styles.strengthBarContainer}>
                  <View style={[styles.strengthBarFill, { width: `${(passwordStrength / 5) * 100}%`, backgroundColor: strengthColor }]} />
                </View>
                {renderCriterion('At least 8 characters', password.length >= 8)}
                {renderCriterion('1 uppercase letter', /[A-Z]/.test(password))}
                {renderCriterion('1 lowercase letter', /[a-z]/.test(password))}
                {renderCriterion('1 number', /\d/.test(password))}
                {renderCriterion('1 special symbol (@$!%*?&)', /[@$!%*?&]/.test(password))}
              </View>
            )}
          </Animated.View>

          <Animated.View layout={LinearTransition.springify().damping(14)} style={styles.inputGroup}>
            <Text style={styles.label}>Confirm Password</Text>
            <TextInput
              style={styles.input}
              placeholder="Confirm your password"
              placeholderTextColor="#A0AEC0"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry
            />
            {confirmPassword.length > 0 && password.length > 0 && (
              <View style={styles.passwordCriteriaContainer}>
                {renderCriterion('Passwords match', password === confirmPassword)}
              </View>
            )}
          </Animated.View>

          <Animated.View layout={LinearTransition.springify().damping(14)}>
            <TouchableOpacity 
              style={styles.button} 
              onPress={handleRegister}
              disabled={loading}
            >
            {loading ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.buttonText}>Sign Up</Text>
            )}
            </TouchableOpacity>
          </Animated.View>

          <Animated.View layout={LinearTransition.springify().damping(14)} style={styles.footer}>
            <Text style={styles.footerText}>Already have an account? </Text>
            <TouchableOpacity onPress={() => {
              Keyboard.dismiss();
              router.replace('/(auth)/login');
            }}>
              <Text style={styles.linkText}>Sign In</Text>
            </TouchableOpacity>
          </Animated.View>
        </Animated.View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F4F7FB',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 40,
  },
  header: {
    marginBottom: 32,
    alignItems: 'center',
  },
  title: {
    fontSize: 32,
    fontWeight: '800',
    color: '#1A365D',
    marginBottom: 8,
    letterSpacing: -1,
  },
  subtitle: {
    fontSize: 16,
    color: '#4A5568',
    fontWeight: '500',
  },
  formContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.05,
    shadowRadius: 20,
    elevation: 5,
  },
  roleSelector: {
    flexDirection: 'row',
    backgroundColor: '#F7FAFC',
    borderRadius: 12,
    padding: 4,
    marginBottom: 24,
    position: 'relative',
  },
  activeIndicator: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    width: '48%',
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  roleButton: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderRadius: 8,
    zIndex: 1,
  },
  roleText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#718096',
  },
  roleTextActive: {
    color: '#007BFF',
  },
  inputGroup: {
    marginBottom: 16,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2D3748',
    marginBottom: 8,
    marginLeft: 4,
  },
  input: {
    backgroundColor: '#F7FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: '#2D3748',
  },
  imagePickerButton: {
    backgroundColor: '#F7FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderStyle: 'dashed',
    borderRadius: 12,
    overflow: 'hidden',
    height: 120,
    justifyContent: 'center',
    alignItems: 'center',
  },
  licenseImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  imagePlaceholder: {
    alignItems: 'center',
  },
  imagePlaceholderText: {
    marginTop: 8,
    color: '#007BFF',
    fontWeight: '600',
    fontSize: 14,
  },
  passwordCriteriaContainer: {
    marginTop: 12,
    paddingHorizontal: 4,
  },
  criterionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  criterionText: {
    fontSize: 13,
    color: '#A0AEC0',
    marginLeft: 8,
  },
  criterionTextValid: {
    color: '#38A169',
    fontWeight: '600',
  },
  strengthHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  strengthLabel: {
    fontSize: 13,
    color: '#4A5568',
    fontWeight: '500',
  },
  strengthText: {
    fontSize: 13,
    fontWeight: '700',
  },
  strengthBarContainer: {
    height: 6,
    backgroundColor: '#E2E8F0',
    borderRadius: 3,
    marginBottom: 12,
    overflow: 'hidden',
  },
  strengthBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  button: {
    backgroundColor: '#007BFF',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 16,
    shadowColor: '#007BFF',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 6,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 24,
  },
  footerText: {
    color: '#718096',
    fontSize: 14,
  },
  linkText: {
    color: '#007BFF',
    fontSize: 14,
    fontWeight: '600',
  },
  pharmacySection: {
    overflow: 'hidden',
  }
});
