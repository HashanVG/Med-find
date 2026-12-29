import { Platform } from 'react-native';

export const packaged = Platform.OS === 'web' && typeof window !== 'undefined' &&
  window.location.origin === 'https://appassets.androidplatform.net';

export async function androidRequest(path: string, data: unknown) {
  const response = await fetch('/_device/' + path, {
    headers: { 'X-Medi-Finder': encodeURIComponent(JSON.stringify(data)) }, cache: 'no-store'
  });
  if (!response.ok) throw new Error('Device request failed');
  return response.json();
}
