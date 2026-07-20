import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../services/supabase';
import { useAuthStore } from '../../store/useAuthStore';
import Animated, { FadeInDown } from 'react-native-reanimated';

export default function PendingApprovalScreen() {
  const { user, setIsApproved, signOut } = useAuthStore();
  const [checking, setChecking] = useState(false);

  const checkStatus = async () => {
    if (!user) return;
    setChecking(true);
    try {
      const { data, error } = await supabase
        .from('pharmacies')
        .select('is_approved')
        .eq('user_id', user.id)
        .single();
      
      if (data && data.is_approved) {
        setIsApproved(true);
        // _layout.tsx will automatically redirect them out of this screen once isApproved is true
      }
    } catch (error) {
      console.error('Error checking status:', error);
    } finally {
      setTimeout(() => setChecking(false), 500); // small delay for UX
    }
  };

  return (
    <View style={styles.container}>
      <Animated.View entering={FadeInDown.springify()} style={styles.card}>
        <View style={styles.iconContainer}>
          <Ionicons name="time-outline" size={64} color="#F59E0B" />
        </View>
        <Text style={styles.title}>Registration Pending</Text>
        <Text style={styles.message}>
          Your pharmacy registration is currently under review by our administrators. 
          You will be able to access the dashboard and enter your location details once approved.
        </Text>
        
        <TouchableOpacity 
          style={[styles.button, checking && styles.buttonDisabled]} 
          onPress={checkStatus}
          disabled={checking}
        >
          {checking ? (
            <ActivityIndicator color="white" />
          ) : (
            <Text style={styles.buttonText}>Check Status</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity style={styles.signOutButton} onPress={signOut}>
          <Text style={styles.signOutText}>Sign Out</Text>
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: 'white',
    borderRadius: 24,
    padding: 32,
    width: '100%',
    maxWidth: 400,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 4,
  },
  iconContainer: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: '#FEF3C7',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 12,
    textAlign: 'center',
  },
  message: {
    fontSize: 16,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 32,
  },
  button: {
    backgroundColor: '#0066FF',
    width: '100%',
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
    marginBottom: 16,
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  buttonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  signOutButton: {
    paddingVertical: 12,
  },
  signOutText: {
    color: '#6B7280',
    fontSize: 16,
    fontWeight: '500',
  }
});
