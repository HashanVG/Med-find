import React from 'react';
import { View, Text, StyleSheet, Button } from 'react-native';
import { useAuthStore } from '../../store/useAuthStore';
import { supabase } from '../../services/supabase';

export default function ProfileScreen() {
  const { signOut } = useAuthStore();

  const handleLogout = async () => {
    await supabase.auth.signOut();
    signOut();
  };

  return (
    <View style={styles.container}>
      <Text style={styles.text}>Profile</Text>
      <Button title="Logout" onPress={handleLogout} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  text: { fontSize: 20, marginBottom: 20 },
});
