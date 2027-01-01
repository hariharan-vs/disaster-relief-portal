import type {
  AuditLogEntry,
  CoordinatorUpdateInput,
  IncidentStatus,
  PublicIncident,
  ResponderIncident,
  ResponderReport,
  ResponderSession,
  SubmitReportPayload,
  SubmitReportResult,
  TrackedReport,
} from '../../types/portal';
import { CHENNAI_SEED_INCIDENTS, CHENNAI_SEED_TRACKED } from '../chennaiSeed';
import { fuzzCoord, inferAreaLabel, redactPhoneNumbers } from '../geo';
import type { PortalRepository } from './types';

const INCIDENTS_KEY = 'drp_demo_incidents_v1';
const REPORTS_KEY = 'drp_demo_reports_v1';
const RATE_KEY = 'drp_demo_rate_v1';
const CHANNEL_NAME = 'drp_demo_realtime_v1';

interface StoredDemoReport extends TrackedReport {
  clientSubmissionId: string;
  trackingToken: string;
}

function generateShortCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return `DR-${Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')}`;
}

function generateHexToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors in demo mode
  }
}

/**
 * Local Demo Mode repository used ONLY when VITE_SUPABASE_URL / ANON_KEY are not set.
 * Mirrors the exact public/private fuzzing, redaction, idempotency, rate-limit, and
 * cross-tab live-update contracts of the Supabase backend so Phase 1 can be exercised
 * in a browser immediately.
 */
export class LocalDemoPortalRepository implements PortalRepository {
  readonly mode = 'demo' as const;
  private channel: BroadcastChannel | null = null;
  private listeners = new Set<() => void>();

  constructor() {
    this.ensureSeeded();
    if ('BroadcastChannel' in window) {
      this.channel = new BroadcastChannel(CHANNEL_NAME);
      this.channel.onmessage = () => {
        this.listeners.forEach((cb) => cb());
      };
    }
    window.addEventListener('storage', (e) => {
      if (e.key === INCIDENTS_KEY) {
        this.listeners.forEach((cb) => cb());
      }
    });
  }

  private ensureSeeded(): void {
    const existing = safeRead<PublicIncident[] | null>(INCIDENTS_KEY, null);
    if (!existing || existing.length === 0) {
      safeWrite(INCIDENTS_KEY, CHENNAI_SEED_INCIDENTS);
    }
    const existingReports = safeRead<Record<string, StoredDemoReport> | null>(REPORTS_KEY, null);
    if (!existingReports) {
      const seeded: Record<string, StoredDemoReport> = {};
      for (const [code, report] of Object.entries(CHENNAI_SEED_TRACKED)) {
        seeded[code] = {
          ...report,
          clientSubmissionId: `seed-${code}`,
          trackingToken: code,
        };
      }
      safeWrite(REPORTS_KEY, seeded);
    }
  }

  private checkRateLimit(): void {
    const now = Date.now();
    const recent = safeRead<number[]>(RATE_KEY, []).filter((ts) => now - ts < 60_000);
    if (recent.length >= 5) {
      const retryAfter = Math.max(1, Math.ceil((60_000 - (now - recent[0])) / 1000));
      throw new Error(
        `Too many reports sent recently. Please wait ${retryAfter}s. If this is life-threatening, call 112 immediately.`,
      );
    }
    recent.push(now);
    safeWrite(RATE_KEY, recent);
  }

  async listPublicIncidents(): Promise<PublicIncident[]> {
    this.ensureSeeded();
    return safeRead<PublicIncident[]>(INCIDENTS_KEY, CHENNAI_SEED_INCIDENTS);
  }

  async submitReport(payload: SubmitReportPayload): Promise<SubmitReportResult> {
    this.ensureSeeded();
    const reports = safeRead<Record<string, StoredDemoReport>>(REPORTS_KEY, {});

    // Idempotency check mirroring UNIQUE(client_submission_id)
    const duplicate = Object.values(reports).find(
      (r) => r.clientSubmissionId === payload.clientSubmissionId,
    );
    if (duplicate) {
      return {
        deduplicated: true,
        reportId: duplicate.incidentId,
        incidentId: duplicate.incidentId,
        trackingShortCode: duplicate.trackingShortCode,
        status: duplicate.status,
        priority: duplicate.priority,
        categories: duplicate.categories,
        areaLabel: duplicate.areaLabel,
        approxLat: fuzzCoord(payload.lat),
        approxLng: fuzzCoord(payload.lng),
        createdAt: duplicate.submittedAt,
      };
    }

    this.checkRateLimit();

    const nowIso = new Date().toISOString();
    const incidentId = crypto.randomUUID();
    const reportId = crypto.randomUUID();
    const shortCode = generateShortCode();
    const trackingToken = generateHexToken();
    const approxLat = fuzzCoord(payload.lat);
    const approxLng = fuzzCoord(payload.lng);
    const areaLabel = inferAreaLabel(payload.lat, payload.lng);
    const summaryRedacted = redactPhoneNumbers(payload.description.trim()).slice(0, 220);

    // Phase 1 keeps newly submitted reports as pending human/AI review (Phase 2 adds FastAPI AI)
    const newIncident: PublicIncident = {
      id: incidentId,
      status: 'reported',
      priority: 'moderate',
      categories: payload.categories,
      isVerified: false,
      needsHumanReview: true,
      safetyOverride: false,
      triageStatus: 'pending',
      aiConfidence: null,
      reportCount: 1,
      approxLat,
      approxLng,
      areaLabel,
      primarySummaryRedacted: summaryRedacted,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const incidents = safeRead<PublicIncident[]>(INCIDENTS_KEY, []);
    safeWrite(INCIDENTS_KEY, [newIncident, ...incidents]);

    // Store ONLY public-safe tracked report fields (phone & exact coords are never persisted here)
    reports[shortCode] = {
      trackingShortCode: shortCode,
      incidentId,
      status: 'reported',
      priority: 'moderate',
      categories: payload.categories,
      isVerified: false,
      needsHumanReview: true,
      triageStatus: 'pending',
      safetyOverride: false,
      reportCount: 1,
      areaLabel,
      summaryRedacted,
      submittedAt: nowIso,
      updatedAt: nowIso,
      clientSubmissionId: payload.clientSubmissionId,
      trackingToken,
    };
    safeWrite(REPORTS_KEY, reports);

    // Broadcast live update to this tab and any sibling tabs
    this.listeners.forEach((cb) => cb());
    this.channel?.postMessage({ type: 'incident_added', incidentId });

    return {
      deduplicated: false,
      reportId,
      incidentId,
      trackingShortCode: shortCode,
      trackingToken,
      status: 'reported',
      priority: 'moderate',
      categories: payload.categories,
      areaLabel,
      approxLat,
      approxLng,
      createdAt: nowIso,
    };
  }

  async trackReport(codeOrToken: string): Promise<TrackedReport | null> {
    this.ensureSeeded();
    const q = codeOrToken.trim();
    if (q.length < 6) return null;

    const reports = safeRead<Record<string, StoredDemoReport>>(REPORTS_KEY, {});
    const match = Object.values(reports).find(
      (r) => r.trackingShortCode.toUpperCase() === q.toUpperCase() || r.trackingToken === q,
    );
    if (!match) return null;

    const incidents = safeRead<PublicIncident[]>(INCIDENTS_KEY, []);
    const inc = incidents.find((i) => i.id === match.incidentId);
    return {
      trackingShortCode: match.trackingShortCode,
      incidentId: match.incidentId,
      status: inc?.status ?? match.status,
      priority: inc?.priority ?? match.priority,
      categories: inc?.categories ?? match.categories,
      isVerified: inc?.isVerified ?? match.isVerified,
      needsHumanReview: inc?.needsHumanReview ?? match.needsHumanReview,
      triageStatus: inc?.triageStatus ?? match.triageStatus,
      safetyOverride: inc?.safetyOverride ?? match.safetyOverride,
      reportCount: inc?.reportCount ?? match.reportCount,
      areaLabel: match.areaLabel,
      summaryRedacted: match.summaryRedacted,
      submittedAt: match.submittedAt,
      updatedAt: inc?.updatedAt ?? match.updatedAt,
    };
  }

  subscribeToIncidents(onChange: () => void): () => void {
    this.listeners.add(onChange);
    return () => {
      this.listeners.delete(onChange);
    };
  }

  async getResponderSession(): Promise<ResponderSession | null> {
    return null;
  }

  async signInResponder(): Promise<ResponderSession> {
    throw new Error('Responder sign-in requires live Supabase credentials in web/.env.');
  }

  async signOutResponder(): Promise<void> {
    // No-op in demo mode
  }

  onAuthChange(): () => void {
    return () => {};
  }

  async listResponderIncidents(): Promise<ResponderIncident[]> {
    return [];
  }

  async listIncidentReports(): Promise<ResponderReport[]> {
    return [];
  }

  async updateIncidentStatus(_incidentId: string, _status: IncidentStatus): Promise<void> {
    throw new Error('Status updates require live Supabase credentials in web/.env.');
  }

  async coordinatorUpdateIncident(
    _incidentId: string,
    _patch: CoordinatorUpdateInput,
  ): Promise<void> {
    throw new Error('Coordinator actions require live Supabase credentials in web/.env.');
  }

  async listAuditLog(): Promise<AuditLogEntry[]> {
    return [];
  }
}
