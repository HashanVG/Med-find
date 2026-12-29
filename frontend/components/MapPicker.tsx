import React, { useState, useEffect, useRef } from 'react';
import { View, StyleSheet, Keyboard, Platform, Text, TextInput, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import PickerMap from './PickerMap';

type Place = { place_id: number; lat: string; lon: string; display_name: string };

export interface PickerMapProps {
  lat: number;
  lng: number;
  onLocationSelect: (location: { lat: number; lng: number }) => void;
}

interface MapPickerProps {
  initialLocation?: { lat: number; lng: number };
  onLocationSelect: (location: { lat: number; lng: number }) => void;
}

export default function MapPicker({ initialLocation, onLocationSelect }: MapPickerProps) {
  const defaultLat = initialLocation?.lat || 6.9271; // Colombo, Sri Lanka default
  const defaultLng = initialLocation?.lng || 79.8612;

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Place[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchMessage, setSearchMessage] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);


  const handleSearch = async () => {
    const query = searchQuery.trim();
    if (!query || isSearching) return;
    Keyboard.dismiss();
    const controller = new AbortController();
    request.current = controller;
    setSearchMessage('');
    setSearchResults([]);
    setIsSearching(true);
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5&countrycodes=lk`, {
        signal: controller.signal,
        headers: Platform.OS === 'web' ? undefined : { 'User-Agent': 'MediFinder/1.0 (Med-find)' },
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      if (controller.signal.aborted) return;
      if (!Array.isArray(data)) throw new Error('Invalid search response');
      if (!data.length) setSearchMessage('No matches in Sri Lanka. Try a nearby town or tap the map.');
      setSearchResults(data);
    } catch {
      if (!controller.signal.aborted) setSearchMessage('Search unavailable. Try again or tap the map.');
    } finally {
      if (!controller.signal.aborted) setIsSearching(false);
    }
  };

  const selectLocation = (result: Place) => {
    const lat = parseFloat(result.lat);
    const lng = parseFloat(result.lon);

    setSearchQuery(result.display_name.split(',')[0]);
    setSearchResults([]);
    onLocationSelect({ lat, lng });
  };

  return (
    <View style={styles.container}>
      <View style={styles.searchContainer}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search town or address"
          placeholderTextColor="#64748B"
          value={searchQuery}
          onChangeText={(value) => {
            request.current?.abort();
            setIsSearching(false);
            setSearchQuery(value);
            setSearchResults([]);
            setSearchMessage('');
          }}
          returnKeyType="search"
          onSubmitEditing={handleSearch}
        />
        <TouchableOpacity accessibilityLabel="Search location" disabled={isSearching} onPress={handleSearch} style={styles.searchBtn}>
          {isSearching ? <ActivityIndicator size="small" color="#FFF" /> : <Ionicons name="search" size={20} color="#FFF" />}
        </TouchableOpacity>
      </View>

      {!!searchMessage && <Text accessibilityLiveRegion="polite" style={{ marginBottom: 8 }}>{searchMessage}</Text>}
      {searchResults.length > 0 && (
        <View style={styles.resultsContainer}>
          <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={{ maxHeight: 180 }}>
            {searchResults.map(item => (
              <TouchableOpacity key={item.place_id} style={styles.resultItem} onPress={() => selectLocation(item)}>
                <Ionicons name="location-outline" size={20} color="#6B7280" style={{ marginRight: 8, marginTop: 2 }} />
                <Text style={styles.resultText}>{item.display_name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      <View style={styles.mapWrapper}>
        <PickerMap lat={defaultLat} lng={defaultLng} onLocationSelect={onLocationSelect} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'visible',
    borderRadius: 16,
    zIndex: 10,
  },
  searchContainer: {
    flexDirection: 'row',
    marginBottom: 12,
    zIndex: 11,
  },
  searchInput: {
    flex: 1,
    color: '#111827',
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 15,
  },
  searchBtn: {
    backgroundColor: '#0066FF',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    borderRadius: 8,
    marginLeft: 8,
  },
  resultsContainer: {
    backgroundColor: '#FFF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    position: 'absolute',
    top: 54,
    left: 0,
    right: 0,
    zIndex: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 5,
  },
  resultItem: {
    flexDirection: 'row',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  resultText: {
    flex: 1,
    fontSize: 14,
    color: '#374151',
  },
  mapWrapper: {
    flex: 1,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  }
});
