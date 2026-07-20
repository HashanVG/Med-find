import React, { useState, useEffect } from 'react';
import { View, StyleSheet, Platform, Text } from 'react-native';

interface MapPickerProps {
  initialLocation?: { lat: number; lng: number };
  onLocationSelect: (location: { lat: number; lng: number }) => void;
}

export default function MapPicker({ initialLocation, onLocationSelect }: MapPickerProps) {
  const defaultLat = initialLocation?.lat || 6.9271; // Colombo, Sri Lanka default
  const defaultLng = initialLocation?.lng || 79.8612;

  const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
      <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
      <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
      <style>
        body { padding: 0; margin: 0; }
        html, body, #map { height: 100%; width: 100%; }
      </style>
    </head>
    <body>
      <div id="map"></div>
      <script>
        var map = L.map('map').setView([${defaultLat}, ${defaultLng}], 15);
        L.tileLayer('http://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
          maxZoom: 20,
          attribution: '© Google Maps'
        }).addTo(map);

        var marker = L.marker([${defaultLat}, ${defaultLng}]).addTo(map);

        map.on('click', function(e) {
          var lat = e.latlng.lat;
          var lng = e.latlng.lng;
          marker.setLatLng([lat, lng]);
          
          // Send data back to React Native / Web
          var data = JSON.stringify({ type: 'map-click', lat: lat, lng: lng });
          if (window.ReactNativeWebView) {
            window.ReactNativeWebView.postMessage(data);
          } else if (window.parent) {
            window.parent.postMessage(data, '*');
          }
        });
      </script>
    </body>
    </html>
  `;

  if (Platform.OS === 'web') {
    useEffect(() => {
      const handleMessage = (event: MessageEvent) => {
        try {
          if (typeof event.data === 'string') {
            const data = JSON.parse(event.data);
            if (data.type === 'map-click') {
              onLocationSelect({ lat: data.lat, lng: data.lng });
            }
          }
        } catch (e) {}
      };
      window.addEventListener('message', handleMessage);
      return () => window.removeEventListener('message', handleMessage);
    }, [onLocationSelect]);

    return (
      <View style={styles.container}>
        <iframe
          srcDoc={htmlContent}
          style={{ width: '100%', height: '100%', border: 'none' }}
          sandbox="allow-scripts allow-same-origin"
        />
      </View>
    );
  }

  // Native devices need react-native-webview
  return (
    <View style={styles.container}>
       <Text style={{padding: 20, textAlign: 'center'}}>Please test the map on the Web version, or install react-native-webview for mobile testing.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: '#eee',
    borderRadius: 16,
  }
});
