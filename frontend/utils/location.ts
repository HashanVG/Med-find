export interface Coordinates {
  latitude: number;
  longitude: number;
}

// PostGIS points use longitude first, including GeoJSON, WKT and binary EWKB.
export function parsePostGISPoint(value: unknown): Coordinates | null {
  let longitude: number, latitude: number;
  if (value && typeof value === 'object' && 'coordinates' in value && Array.isArray(value.coordinates)) {
    [longitude, latitude] = value.coordinates;
  } else if (typeof value === 'string') {
    const point = value.trim().replace(/^\\x/i, '');
    const match = point.match(/^(?:SRID=4326;)?POINT\s*\(\s*([^\s]+)\s+([^\s]+)\s*\)$/i);
    if (match) {
      longitude = Number(match[1]);
      latitude = Number(match[2]);
    } else {
      if (!/^(00|01)[a-f\d]{40}([a-f\d]{8})?$/i.test(point)) return null;
      const bytes = Uint8Array.from(point.match(/../g)!, hex => parseInt(hex, 16));
      const view = new DataView(bytes.buffer);
      const little = bytes[0] === 1;
      const type = view.getUint32(1, little);
      if (type !== 1 && type !== 0x20000001) return null;
      const offset = type === 1 ? 5 : 9;
      if (bytes.length !== offset + 16) return null;
      longitude = view.getFloat64(offset, little);
      latitude = view.getFloat64(offset + 8, little);
    }
  } else return null;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { latitude, longitude };
}

export function pharmacyDistance(location: unknown, origin: Coordinates | null) {
  const point = parsePostGISPoint(location);
  // Registration assigns this exact Colombo placeholder until the owner sets a pin.
  if (!origin || !point || (point.latitude === 6.9271 && point.longitude === 79.8612)) return null;
  return calculateDistance(origin.latitude, origin.longitude, point.latitude, point.longitude);
}

export function sortByDistance<T extends { location: unknown }>(
  pharmacies: T[], origin: Coordinates | null,
) {
  return pharmacies.map(p => ({ ...p, distance: pharmacyDistance(p.location, origin) }))
    .sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
}

export function nearestPharmacies<T extends { location: unknown }>(pharmacies: T[], origin: Coordinates) {
  return sortByDistance(pharmacies, origin)
    .filter((p): p is T & { distance: number } => p.distance !== null).slice(0, 5);
}

/**
 * Calculates distance between two coordinates in kilometers using Haversine formula
 */
export const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
  const R = 6371; // Radius of the earth in km
  const dLat = deg2rad(lat2 - lat1);
  const dLon = deg2rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const d = R * c; // Distance in km
  return d;
};

const deg2rad = (deg: number): number => {
  return deg * (Math.PI / 180);
};
