import React from 'react';
import { View, StyleSheet } from 'react-native';

export default function PharmacyMap({ location }: { location: { latitude: number, longitude: number } }) {
  return (
    <View style={styles.webMapContainer}>
      {React.createElement('iframe', {
        src: `https://maps.google.com/maps?q=${location.latitude},${location.longitude}&z=15&output=embed`,
        style: { width: '100%', height: '100%', border: 'none' },
        allowFullScreen: false,
        loading: "lazy"
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  webMapContainer: {
    width: '100%',
    height: 160,
    backgroundColor: '#E5E7EB',
    overflow: 'hidden',
  }
});
