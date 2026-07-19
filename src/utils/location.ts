export interface Coordinates {
  latitude: number;
  longitude: number;
}

/**
 * Parses a PostGIS WKB (Well-Known Binary) hex string into Coordinates
 * using pure JavaScript DataView, avoiding Node.js dependencies.
 */
export const parsePostGISPoint = (wkbString: string | null | undefined): Coordinates | null => {
  if (!wkbString) return null;
  try {
    const buffer = new Uint8Array(wkbString.match(/[\da-f]{2}/gi)?.map(h => parseInt(h, 16)) || []);
    const view = new DataView(buffer.buffer);
    
    // byte 0: endianness (1 = little endian)
    const littleEndian = view.getUint8(0) === 1;
    
    // bytes 1-4: WKB type
    const wkbType = view.getUint32(1, littleEndian);
    const hasSrid = (wkbType & 0x20000000) !== 0;
    
    let offset = 5;
    if (hasSrid) {
      offset += 4; // Skip SRID
    }
    
    const longitude = view.getFloat64(offset, littleEndian);
    const latitude = view.getFloat64(offset + 8, littleEndian);
    
    if (isNaN(longitude) || isNaN(latitude)) return null;

    return { latitude, longitude };
  } catch (error) {
    console.error('Failed to parse location WKB string:', error);
    return null;
  }
};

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
