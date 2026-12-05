/**
 * Geographic utility functions (Haversine formula, distance formatting).
 */

/** Calculate distance between two coordinates in meters (Haversine formula) */
export function haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371e3; // Earth radius in meters
    const dLat = (lat2 - lat1) * (Math.PI / 180);
    const dLon = (lon2 - lon1) * (Math.PI / 180);
    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
        Math.sin(dLon / 2) ** 2;
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
}

/** Format distance in meters to a human-readable string (e.g. "350m" or "2.4km") */
export function formatDistance(meters: number): string {
    if (meters < 1000) return `${Math.round(meters)}m`;
    return `${(meters / 1000).toFixed(1)}km`;
}

/** Calculate distance from user to a unit with lat/lng. Returns null if unit has no coordinates. */
export function distanceToUnit(
    userLat: number,
    userLng: number,
    unitLat?: number,
    unitLng?: number
): number | null {
    if (unitLat == null || unitLng == null) return null;
    return haversineDistance(userLat, userLng, unitLat, unitLng);
}

export interface Coords {
    latitude: number;
    longitude: number;
}

const toNumber = (v: unknown): number =>
    typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;

/** Par válido de coordenadas ou null: valor ausente nunca vira o ponto (0, 0). */
export const toCoords = (latitude: unknown, longitude: unknown): Coords | null => {
    const lat = toNumber(latitude);
    const lng = toNumber(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { latitude: lat, longitude: lng };
};

/**
 * Coordenadas digitadas ou coladas ("-29.97, -51.13", com vírgula decimal, "LAT: … LON: …").
 * Exige casas decimais nos dois números, para não confundir com endereço.
 */
export const parseCoords = (text: string): Coords | null => {
    const clean = text.replace(/\b(lat|lon|lng)\b\s*:?/gi, ' ').replace(/[()]/g, ' ').trim();
    const match = clean.match(/^(-?\d{1,3}[.,]\d+)(?:\s*[;,]\s*|\s+)(-?\d{1,3}[.,]\d+)$/);
    return match ? toCoords(match[1].replace(',', '.'), match[2].replace(',', '.')) : null;
};

export const externalMapUrl = ({ latitude, longitude }: Coords): string =>
    `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
