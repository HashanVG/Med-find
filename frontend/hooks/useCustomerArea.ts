import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking, Platform } from 'react-native';
import * as Location from 'expo-location';
import type { Coordinates } from '../utils/location';
import { androidRequest, packaged } from '../utils/androidDevice';

export type Area = Coordinates & { name: string };

const denied = 'Allow location access while using the app, or choose an area.';
const disabled = 'Turn on Location in your phone settings, or choose an area.';

function offerSettings(permission: boolean) {
  Alert.alert(permission ? 'Allow location access' : 'Turn on Location', permission ? denied : disabled, [
    { text: 'Not now', style: 'cancel' },
    { text: 'Open settings', onPress: () => {
      const open = !permission && Platform.OS === 'android'
        ? Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS') : Linking.openSettings();
      void open.catch(() => Alert.alert('Settings', permission ? denied : disabled));
    } },
  ]);
}

async function currentPosition(prompt: boolean, active: () => boolean): Promise<Coordinates> {
  if (Platform.OS === 'web') {
    if (packaged) {
      const status = await androidRequest('location', { ask: prompt });
      if (!status.allowed) throw new Error(denied);
      if (!status.enabled) throw new Error(disabled);
    } else if (!window.isSecureContext) {
      throw new Error('Browser location requires HTTPS or localhost. Use Expo Go or choose an area.');
    } else if (!prompt && navigator.permissions) {
      const status = await navigator.permissions.query({name:'geolocation'}).catch(() => null);
      if (status && status.state !== 'granted') throw new Error(denied);
    }
    if (!active()) throw new Error('Cancelled');
    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => resolve(coords),
        error => reject(new Error(error.code === 1 ? denied : 'No GPS fix')),
        { maximumAge: 30000, enableHighAccuracy: true, timeout: 20000 },
      );
    });
  }
  let permission = await Location.getForegroundPermissionsAsync();
  if (!permission.granted && prompt && active()) {
    if (permission.canAskAgain) permission = await Location.requestForegroundPermissionsAsync();
    else offerSettings(true);
  }
  if (!permission.granted) throw new Error(denied);
  if (!await Location.hasServicesEnabledAsync()) {
    if (prompt && active() && Platform.OS === 'android') {
      try { await Location.enableNetworkProviderAsync(); }
      catch { if (active()) offerSettings(false); }
    } else if (prompt && active()) offerSettings(false);
    if (!await Location.hasServicesEnabledAsync()) throw new Error(disabled);
  }
  if (!active()) throw new Error('Cancelled');
  // Start the fix timeout only after permission and device settings are resolved.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const position = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced, mayShowUserSettingsDialog: false }),
      new Promise<never>((_,reject) => { timer = setTimeout(() => reject(new Error('No GPS fix')), 20000); }),
    ]);
    return position.coords;
  } finally { clearTimeout(timer); }
}

export function useAreaSource(customerId?: string) {
  const [area, setArea] = useState<Area | null>(null);
  const [locating, setLocating] = useState(true);
  const [locationError, setLocationError] = useState('');
  const request = useRef(0);
  const inFlight = useRef(false);
  const manual = useRef(false);
  const hasFix = useRef(false);

  const selectArea = (next: Area) => {
    // A late GPS response must never replace a manually selected area.
    request.current++;
    inFlight.current = false;
    manual.current = true;
    setArea(next);
    setLocating(false);
    setLocationError('');
  };

  const refresh = useCallback(async (prompt: boolean, force = false) => {
    if (!customerId || manual.current || (inFlight.current && !force)) return;
    inFlight.current = true;
    const id = ++request.current;
    if (!hasFix.current) setLocating(true);
    try {
      const { latitude, longitude } = await currentPosition(prompt, () => request.current === id);
      if (request.current === id) {
        hasFix.current = true;
        setLocationError('');
        setArea({ latitude, longitude, name: 'Current location' });
      }
    } catch (error) {
      if (request.current === id) {
        const message = error instanceof Error ? error.message : '';
        if (message === denied || message === disabled || message.startsWith('Browser location')) {
          hasFix.current = false;
          setArea(null);
          setLocationError(message);
        } else setLocationError(hasFix.current ? 'Showing your last known location.' :
          'Could not find your position. Retry or choose an area.');
      }
    } finally {
      if (request.current === id) {
        inFlight.current = false;
        setLocating(false);
      }
    }
  }, [customerId]);

  const locate = useCallback(() => {
    manual.current = false;
    hasFix.current = false;
    setArea(null);
    refresh(true, true);
  }, [refresh]);

  useEffect(() => {
    if (!customerId) return;
    const onDeviceChange = () => refresh(false, true);
    if (packaged) window.addEventListener('medifinder-location', onDeviceChange);
    locate();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refresh(false);
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active' && (hasFix.current || packaged || Platform.OS !== 'web')) refresh(false);
    }, 60000);
    return () => {
      request.current++;
      inFlight.current = false;
      if (packaged) window.removeEventListener('medifinder-location', onDeviceChange);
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
