import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import DeliveryHistory from '../../components/DeliveryHistory';

export default function Orders() {
  return (
    <View style={styles.container}>
      <Text accessibilityRole="header" style={styles.title}>Orders</Text>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 150 }}>
        <DeliveryHistory seller />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: '#0F172A',
    padding: 20,
    backgroundColor: '#FFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
});
