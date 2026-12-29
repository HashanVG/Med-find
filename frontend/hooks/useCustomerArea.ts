import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as Location from 'expo-location';
import type { Coordinates } from '../utils/location';

export type Area = Coordinates & { name: string };

async function currentPosition(prompt: boolean): Promise<Coordinates> {
  if (Platform.OS === 'web') {
    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => resolve(coords), reject,
        { maximumAge: 0, enableHighAccuracy: true, timeout: 15000 },
      );
    });
  }
  const permission = await (prompt ? Location.requestForegroundPermissionsAsync() : Location.getForegroundPermissionsAsync());
  if (!permission.granted) throw new Error('Location permission denied');
  const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  return position.coords;
}

export function useAreaSource(customerId?: string) {
  const [area, setArea] = useState<Area | null>(null);
  const [locating, setLocating] = useState(true);
  const [locationError, setLocationError] = useState('');
  const request = useRef(0);
  const manual = useRef(false);
  const hasFix = useRef(false);

  const selectArea = (next: Area) => {
    // A late GPS response must never replace a manually selected area.
    request.current++;
    manual.current = true;
    setArea(next);
    setLocating(false);
    setLocationError('');
  };

  const refresh = useCallback(async (prompt: boolean) => {
    if (!customerId || manual.current) return;
    const id = ++request.current;
    if (!hasFix.current) setLocating(true);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const { latitude, longitude } = await Promise.race([
        currentPosition(prompt),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Location timeout')), 20000);
        }),
      ]);
      if (request.current === id) {
        hasFix.current = true;
        setLocationError('');
        setArea({ latitude, longitude, name: 'Current location' });
      }
    } catch {
      if (request.current === id) {
        setLocationError(hasFix.current ? 'Showing your last known location.' :
          'Could not get your location. Allow location access or choose an area.');
      }
    } finally {
      clearTimeout(timer);
      if (request.current === id) setLocating(false);
    }
  }, [customerId]);

  const locate = useCallback(() => {
    manual.current = false;
    hasFix.current = false;
    setArea(null);
    refresh(true);
  }, [refresh]);

  useEffect(() => {
    if (!customerId) return;
    locate();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refresh(false);
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active' && (hasFix.current || Platform.OS !== 'web')) refresh(false);
    }, 60000);
    return () => {
      request.current++;
      clearInterval(timer);
      subscription.remove();
    };
  }, [customerId, locate, refresh]);

  return { area, locating, locationError, selectArea, locate };
}

export const AreaContext = createContext<ReturnType<typeof useAreaSource> | null>(null);

export function useCustomerArea() {
  const value = useContext(AreaContext);
  if (!value) throw new Error('Customer area provider is missing');
  return value;
}
