import React, { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';
import MapView, { Marker, type LatLng } from 'react-native-maps';
import type { PickerMapProps } from './MapPicker';

export default function PickerMap({ lat, lng, onLocationSelect }: PickerMapProps) {
  const map = useRef<MapView>(null);
  const coordinate = { latitude: lat, longitude: lng };

  useEffect(() => {
    map.current?.animateCamera({ center: { latitude: lat, longitude: lng } }, { duration: 300 });
  }, [lat, lng]);

  const select = ({ latitude, longitude }: LatLng) => {
    onLocationSelect({ lat: latitude, lng: longitude });
  };

  return (
    <MapView
      ref={map}
      style={StyleSheet.absoluteFill}
      initialRegion={{ ...coordinate, latitudeDelta: 0.01, longitudeDelta: 0.01 }}
      onPress={event => select(event.nativeEvent.coordinate)}
      toolbarEnabled={false}
    >
      <Marker
        draggable
        coordinate={coordinate}
        onDragEnd={event => select(event.nativeEvent.coordinate)}
      />
    </MapView>
  );
}
