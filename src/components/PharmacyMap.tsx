import React from 'react';
import { StyleSheet } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

export default function PharmacyMap({ location }: { location: { latitude: number, longitude: number } }) {
  return (
    <MapView 
      style={styles.mapView}
      initialRegion={{
        latitude: location.latitude,
        longitude: location.longitude,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      }}
      scrollEnabled={false}
      zoomEnabled={false}
    >
      <Marker coordinate={location} />
    </MapView>
  );
}

const styles = StyleSheet.create({
  mapView: {
    width: '100%',
    height: 160,
  }
});
