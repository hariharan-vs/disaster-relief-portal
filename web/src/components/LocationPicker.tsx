import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Crosshair, MapPin, Shield } from 'lucide-react';
import { CHENNAI_CENTER, fuzzCoord, inferAreaLabel } from '../lib/geo';

interface LocationPickerProps {
  lat: number | null;
  lng: number | null;
  onChange: (lat: number, lng: number, source: 'gps' | 'manual') => void;
}

const TILE_URL =
  (import.meta.env.VITE_TILE_URL as string | undefined) ||
  'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTR =
  (import.meta.env.VITE_TILE_ATTRIBUTION as string | undefined) ||
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export function LocationPicker({ lat, lng, onChange }: LocationPickerProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);
  const fuzzCircleRef = useRef<L.Circle | null>(null);
  const [locating, setLocating] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [source, setSource] = useState<'gps' | 'manual' | null>(null);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const initialCenter: [number, number] =
      lat !== null && lng !== null ? [lat, lng] : CHENNAI_CENTER;
    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
      zoom: lat !== null ? 15 : 12,
      scrollWheelZoom: false,
    });

    L.tileLayer(TILE_URL, { attribution: TILE_ATTR, maxZoom: 19 }).addTo(map);

    map.on('click', (ev: L.LeafletMouseEvent) => {
      onChange(ev.latlng.lat, ev.latlng.lng, 'manual');
      setSource('manual');
      setStatusMsg('Manual pin placed. Volunteers receive this exact point; public map sees a ~400 m area.');
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      fuzzCircleRef.current = null;
    };
    // Mount map once; updates handled in the effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || lat === null || lng === null) return;

    const exact: [number, number] = [lat, lng];
    const approx: [number, number] = [fuzzCoord(lat), fuzzCoord(lng)];

    if (!markerRef.current) {
      markerRef.current = L.circleMarker(exact, {
        radius: 8,
        color: '#ffffff',
        weight: 2.5,
        fillColor: '#dc2626',
        fillOpacity: 1,
      }).addTo(map);
    } else {
      markerRef.current.setLatLng(exact);
    }

    if (!fuzzCircleRef.current) {
      fuzzCircleRef.current = L.circle(approx, {
        radius: 260,
        color: '#1d4ed8',
        weight: 1.5,
        dashArray: '5 4',
        fillColor: '#3b82f6',
        fillOpacity: 0.12,
      }).addTo(map);
    } else {
      fuzzCircleRef.current.setLatLng(approx);
    }

    map.setView(exact, Math.max(map.getZoom(), 14), { animate: true });
  }, [lat, lng]);

  const handleUseGps = () => {
    setStatusMsg(null);
    if (!('geolocation' in navigator)) {
      setStatusMsg('GPS is unavailable in this browser. Tap the map below to drop a pin manually.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const { latitude, longitude, accuracy } = pos.coords;
        onChange(latitude, longitude, 'gps');
        setSource('gps');
        setStatusMsg(
          `GPS locked (±${Math.round(accuracy)} m). Tap the map to adjust if needed.`,
        );
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setStatusMsg('Location permission denied. Tap the map below to drop a pin manually.');
        } else {
          setStatusMsg('Could not get GPS fix. Tap the map below to drop a pin manually.');
        }
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    );
  };

  const areaName = lat !== null && lng !== null ? inferAreaLabel(lat, lng) : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleUseGps}
          disabled={locating}
          className="inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors"
        >
          <Crosshair className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{locating ? 'Locating GPS…' : 'Use My GPS Location'}</span>
        </button>

        {lat !== null && lng !== null ? (
          <div className="flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-950 tabular-nums">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
            <span>
              <strong>{areaName}</strong> · {source === 'gps' ? 'GPS' : 'Manual pin'} ({lat.toFixed(4)}, {lng.toFixed(4)})
            </span>
          </div>
        ) : (
          <span className="text-xs font-medium text-slate-600">
            Or tap anywhere on the map below to drop a pin.
          </span>
        )}
      </div>

      {statusMsg && (
        <p role="status" aria-live="polite" className="text-xs font-medium text-slate-700">
          {statusMsg}
        </p>
      )}

      <div
        ref={mapContainerRef}
        className="h-64 w-full overflow-hidden rounded-lg border border-slate-300 bg-slate-200"
        aria-label="Interactive location picker map. Click or tap to place emergency pin."
      />

      <p className="flex items-start gap-1.5 text-xs text-slate-600">
        <Shield className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-700" aria-hidden="true" />
        <span>
          <strong>Privacy protection:</strong> The dashed blue circle shows the approximate ~400 m zone shown on the public map. Exact pin coordinates are visible only to authenticated volunteers and coordinators.
        </span>
      </p>
    </div>
  );
}
