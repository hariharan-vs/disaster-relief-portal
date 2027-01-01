import type { PublicIncident } from '../types/portal';
import { PRIORITY_META } from '../types/portal';

export const CHENNAI_CENTER: [number, number] = [13.0285, 80.2206];
export const CHENNAI_DEFAULT_ZOOM = 11;

export const CHENNAI_AREAS: Array<{ name: string; lat: number; lng: number }> = [
  { name: 'Adyar', lat: 13.0012, lng: 80.2565 },
  { name: 'Velachery', lat: 12.9788, lng: 80.2209 },
  { name: 'T. Nagar', lat: 13.0418, lng: 80.2341 },
  { name: 'Tambaram', lat: 12.9249, lng: 80.1000 },
  { name: 'Mylapore', lat: 13.0339, lng: 80.2619 },
  { name: 'Sholinganallur', lat: 12.9010, lng: 80.2279 },
  { name: 'Guindy', lat: 13.0067, lng: 80.2206 },
  { name: 'Perambur', lat: 13.1186, lng: 80.2330 },
  { name: 'Saidapet', lat: 13.0213, lng: 80.2231 },
  { name: 'Besant Nagar', lat: 13.0002, lng: 80.2668 },
  { name: 'Anna Nagar', lat: 13.0850, lng: 80.2101 },
  { name: 'Egmore', lat: 13.0732, lng: 80.2609 },
  { name: 'Porur', lat: 13.0382, lng: 80.1565 },
  { name: 'Madipakkam', lat: 12.9647, lng: 80.1961 },
];

/** Deterministic ~400 m grid snap matching Postgres public.fuzz_coord(). */
export function fuzzCoord(val: number): number {
  return Math.round(val / 0.0036) * 0.0036;
}

/** Strips phone-like digit sequences matching Postgres public.redact_phone_numbers(). */
export function redactPhoneNumbers(input: string): string {
  return input.replace(
    /(\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}|(\+?\d[\d\s-]{7,13}\d)/g,
    '[phone hidden]',
  );
}

export function inferAreaLabel(lat: number, lng: number): string {
  let closest = 'Greater Chennai';
  let minDistSq = Infinity;
  for (const area of CHENNAI_AREAS) {
    const dLat = lat - area.lat;
    const dLng = lng - area.lng;
    const distSq = dLat * dLat + dLng * dLng;
    if (distSq < minDistSq) {
      minDistSq = distSq;
      closest = area.name;
    }
  }
  return minDistSq < 0.0036 ? closest : `Area ${lat.toFixed(2)}, ${lng.toFixed(2)}`;
}

/** Detects obvious Tamil script or common Tanglish markers to hint language. */
export function detectLanguageHint(text: string): 'en' | 'ta' | 'tanglish' | 'mixed' {
  const hasTamil = /[\u0B80-\u0BFF]/.test(text);
  const hasLatin = /[A-Za-z]/.test(text);
  const hasTanglishCue = /\b(thanni|thannila|kaapathunga|kitta|iruku|illa|mudinjiduchu|vizhundhuruku|amman|paatti|kozhandha|veedu|romba|veetla|la)\b/i.test(text);
  if (hasTamil && hasLatin) return 'mixed';
  if (hasTamil) return 'ta';
  if (hasTanglishCue) return 'tanglish';
  return 'en';
}

export function sortIncidentsByPriority(incidents: PublicIncident[]): PublicIncident[] {
  return [...incidents].sort((a, b) => {
    // Resolved incidents sink below active ones
    const aResolved = a.status === 'resolved' ? 1 : 0;
    const bResolved = b.status === 'resolved' ? 1 : 0;
    if (aResolved !== bResolved) return aResolved - bResolved;

    // Priority rank (critical -> high -> moderate)
    const rankDiff = PRIORITY_META[a.priority].rank - PRIORITY_META[b.priority].rank;
    if (rankDiff !== 0) return rankDiff;

    // Life-threat safety overrides float to the top
    if (a.safetyOverride !== b.safetyOverride) return a.safetyOverride ? -1 : 1;

    // Multi-report incidents outrank single reports of same severity
    if (a.reportCount !== b.reportCount) return b.reportCount - a.reportCount;

    // Most recent first
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

export function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  return `${diffDay}d ago`;
}
