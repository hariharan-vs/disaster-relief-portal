import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet.markercluster';
import { CHENNAI_CENTER, CHENNAI_DEFAULT_ZOOM, formatRelativeTime } from '../lib/geo';
import { CATEGORY_META, PRIORITY_META, STATUS_META, type PublicIncident } from '../types/portal';

const TILE_URL =
  (import.meta.env.VITE_TILE_URL as string | undefined) ||
  'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTR =
  (import.meta.env.VITE_TILE_ATTRIBUTION as string | undefined) ||
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

interface CommandMapProps {
  incidents: PublicIncident[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

interface CustomMarker extends L.Marker {
  __drpPriority?: PublicIncident['priority'];
  __drpStatus?: PublicIncident['status'];
}

function buildPinIcon(incident: PublicIncident, isSelected: boolean): L.DivIcon {
  const color =
    incident.status === 'resolved' ? '#15803d' : PRIORITY_META[incident.priority].hex;
  const classes = ['drp-pin'];
  if (incident.priority === 'critical' && incident.status !== 'resolved') {
    classes.push('drp-pin--critical');
  }
  if (incident.status === 'resolved') classes.push('drp-pin--resolved');
  if (incident.needsHumanReview) classes.push('drp-pin--review');
  if (isSelected) classes.push('drp-pin--selected');

  const label = incident.reportCount > 1 ? String(incident.reportCount) : incident.priority[0].toUpperCase();
  const wrapper = document.createElement('div');
  wrapper.className = classes.join(' ');
  wrapper.style.backgroundColor = color;
  wrapper.textContent = label;

  return L.divIcon({
    html: wrapper.outerHTML,
    className: 'drp-pin-wrapper',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -18],
  });
}

/** Builds popup content strictly with textContent / DOM APIs (prevents XSS). */
function buildPopupElement(incident: PublicIncident): HTMLElement {
  const root = document.createElement('div');
  root.style.minWidth = '220px';
  root.style.maxWidth = '280px';
  root.style.fontFamily = 'inherit';

  const header = document.createElement('div');
  header.style.display = 'flex';
  header.style.alignItems = 'center';
  header.style.justifyContent = 'space-between';
  header.style.gap = '6px';
  header.style.marginBottom = '6px';

  const area = document.createElement('strong');
  area.style.fontSize = '14px';
  area.style.color = '#0f172a';
  area.textContent = incident.areaLabel;

  const badge = document.createElement('span');
  badge.style.fontSize = '10px';
  badge.style.fontWeight = '800';
  badge.style.textTransform = 'uppercase';
  badge.style.padding = '2px 6px';
  badge.style.borderRadius = '4px';
  badge.style.color = '#ffffff';
  badge.style.backgroundColor =
    incident.status === 'resolved' ? '#15803d' : PRIORITY_META[incident.priority].hex;
  badge.textContent =
    incident.status === 'resolved' ? 'Resolved' : PRIORITY_META[incident.priority].label;

  header.append(area, badge);

  const meta = document.createElement('div');
  meta.style.fontSize = '11px';
  meta.style.color = '#475569';
  meta.style.marginBottom = '6px';
  const catNames =
    incident.categories.map((c) => CATEGORY_META[c].short).join(', ') || 'Uncategorized';
  meta.textContent = `${STATUS_META[incident.status].label} · ${catNames} · ${incident.reportCount} report${incident.reportCount === 1 ? '' : 's'} · ${formatRelativeTime(incident.createdAt)}`;

  const body = document.createElement('p');
  body.style.fontSize = '12px';
  body.style.lineHeight = '1.4';
  body.style.color = '#1e293b';
  body.style.margin = '0 0 6px';
  body.textContent = incident.primarySummaryRedacted;

  const flags = document.createElement('div');
  flags.style.fontSize = '11px';
  flags.style.fontWeight = '600';
  flags.style.color = incident.needsHumanReview
    ? '#6d28d9'
    : incident.isVerified
      ? '#047857'
      : '#64748b';
  flags.textContent = [
    incident.isVerified ? 'Verified' : 'Unverified',
    incident.needsHumanReview ? 'Flagged for human review' : null,
    incident.safetyOverride ? 'Life-threat keyword rule' : null,
    '~400 m public area',
  ]
    .filter(Boolean)
    .join(' · ');

  root.append(header, meta, body, flags);
  return root;
}

export function CommandMap({ incidents, selectedId, onSelect }: CommandMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const clusterRef = useRef<L.MarkerClusterGroup | null>(null);
  const markersByIdRef = useRef<Map<string, CustomMarker>>(new Map());

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: CHENNAI_CENTER,
      zoom: CHENNAI_DEFAULT_ZOOM,
      preferCanvas: true,
    });

    L.tileLayer(TILE_URL, {
      attribution: TILE_ATTR,
      maxZoom: 19,
    }).addTo(map);

    const clusterGroup = L.markerClusterGroup({
      chunkedLoading: true,
      maxClusterRadius: 48,
      spiderfyOnMaxZoom: true,
      showCoverageOnHover: false,
      iconCreateFunction: (cluster) => {
        const children = cluster.getAllChildMarkers() as CustomMarker[];
        const hasCritical = children.some(
          (m) => m.__drpPriority === 'critical' && m.__drpStatus !== 'resolved',
        );
        const hasHigh = children.some(
          (m) => m.__drpPriority === 'high' && m.__drpStatus !== 'resolved',
        );
        const variant = hasCritical ? 'critical' : hasHigh ? 'high' : 'moderate';
        const count = cluster.getChildCount();
        const size = count >= 50 ? 46 : count >= 10 ? 40 : 34;

        const el = document.createElement('div');
        el.className = `drp-cluster drp-cluster--${variant}`;
        el.style.width = `${size}px`;
        el.style.height = `${size}px`;
        el.textContent = String(count);

        return L.divIcon({
          html: el.outerHTML,
          className: 'drp-pin-wrapper',
          iconSize: [size, size],
        });
      },
    });

    map.addLayer(clusterGroup);
    mapRef.current = map;
    clusterRef.current = clusterGroup;

    // Ensure Leaflet sizes properly when container transitions on mobile
    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      clusterRef.current = null;
      markersByIdRef.current.clear();
    };
  }, []);

  useEffect(() => {
    const cluster = clusterRef.current;
    if (!cluster) return;

    cluster.clearLayers();
    const map = new Map<string, CustomMarker>();

    for (const incident of incidents) {
      const marker = L.marker([incident.approxLat, incident.approxLng], {
        icon: buildPinIcon(incident, incident.id === selectedId),
        title: `${incident.areaLabel} — ${PRIORITY_META[incident.priority].label} (${STATUS_META[incident.status].label})`,
      }) as CustomMarker;

      marker.__drpPriority = incident.priority;
      marker.__drpStatus = incident.status;
      marker.bindPopup(() => buildPopupElement(incident), { maxWidth: 300 });
      marker.on('click', () => onSelect(incident.id));

      cluster.addLayer(marker);
      map.set(incident.id, marker);
    }

    markersByIdRef.current = map;
  }, [incidents, selectedId, onSelect]);

  useEffect(() => {
    const map = mapRef.current;
    const cluster = clusterRef.current;
    if (!map || !cluster || !selectedId) return;
    const marker = markersByIdRef.current.get(selectedId);
    if (!marker) return;

    cluster.zoomToShowLayer(marker, () => {
      marker.openPopup();
    });
  }, [selectedId]);

  return (
    <div className="relative h-full w-full min-h-[380px]">
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label="Live disaster relief map showing approximate incident zones around Chennai"
      />
      <div
        aria-label="Map pin legend"
        className="pointer-events-none absolute bottom-16 left-3 z-[400] flex flex-wrap gap-1.5 rounded-lg border border-slate-300 bg-white/95 px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 shadow-sm backdrop-blur-sm md:bottom-3"
      >
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-red-600" aria-hidden="true" /> Critical
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-orange-600" aria-hidden="true" /> High
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-700" aria-hidden="true" /> Moderate
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-700" aria-hidden="true" /> Resolved
        </span>
        <span className="inline-flex items-center gap-1 text-violet-800">
          <span
            className="h-2.5 w-2.5 rounded-full border border-dashed border-violet-700 bg-violet-100"
            aria-hidden="true"
          />{' '}
          Review
        </span>
      </div>
    </div>
  );
}
