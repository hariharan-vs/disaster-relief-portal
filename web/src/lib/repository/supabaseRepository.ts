import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type {
  AppRole,
  AuditLogEntry,
  Category,
  CoordinatorUpdateInput,
  IncidentStatus,
  LanguageHint,
  Priority,
  PublicIncident,
  ResponderIncident,
  ResponderReport,
  ResponderSession,
  SubmitReportPayload,
  SubmitReportResult,
  TrackedReport,
  TriageStatus,
} from '../../types/portal';
import type { PortalRepository } from './types';

interface IncidentPublicRow {
  id: string;
  status: IncidentStatus;
  priority: Priority;
  categories: Category[];
  is_verified: boolean;
  needs_human_review: boolean;
  safety_override: boolean;
  triage_status: TriageStatus;
  ai_confidence: number | null;
  report_count: number;
  approx_lat: number;
  approx_lng: number;
  area_label: string;
  primary_summary_redacted: string;
  created_at: string;
  updated_at: string;
}

interface IncidentPrivateRow {
  incident_id: string;
  exact_lat: number;
  exact_lng: number;
}

interface ReportRow {
  id: string;
  tracking_short_code: string;
  incident_id: string;
  description: string;
  language_hint: LanguageHint;
  categories: Category[];
  priority: Priority;
  triage_status: TriageStatus;
  safety_override: boolean;
  created_at: string;
}

interface ReportPrivateRow {
  report_id: string;
  exact_lat: number;
  exact_lng: number;
  phone: string | null;
  photo_path: string | null;
}

interface AuditLogRow {
  id: number;
  actor_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

function mapIncident(row: IncidentPublicRow): PublicIncident {
  return {
    id: row.id,
    status: row.status,
    priority: row.priority,
    categories: row.categories ?? [],
    isVerified: Boolean(row.is_verified),
    needsHumanReview: Boolean(row.needs_human_review),
    safetyOverride: Boolean(row.safety_override),
    triageStatus: row.triage_status,
    aiConfidence: row.ai_confidence,
    reportCount: row.report_count,
    approxLat: row.approx_lat,
    approxLng: row.approx_lng,
    areaLabel: row.area_label,
    primarySummaryRedacted: row.primary_summary_redacted,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class SupabasePortalRepository implements PortalRepository {
  readonly mode = 'supabase' as const;
  private readonly client: SupabaseClient;
  private readonly supabaseUrl: string;
  private readonly anonKey: string;
  private channelSeq = 0;

  constructor(supabaseUrl: string, anonKey: string) {
    this.supabaseUrl = supabaseUrl.replace(/\/$/, '');
    this.anonKey = anonKey;
    this.client = createClient(this.supabaseUrl, this.anonKey);
  }

  private async resolveSession(user: User | null): Promise<ResponderSession | null> {
    if (!user) return null;
    const { data, error } = await this.client
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) {
      console.error('Failed to look up user role:', error);
    }
    const role = (data?.role as AppRole | undefined) ?? null;
    return {
      userId: user.id,
      email: user.email ?? '',
      role,
    };
  }

  async listPublicIncidents(): Promise<PublicIncident[]> {
    const { data, error } = await this.client
      .from('incidents_public')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500);

    if (error) {
      throw new Error(`Failed to load incidents: ${error.message}`);
    }
    return ((data ?? []) as IncidentPublicRow[]).map(mapIncident);
  }

  async submitReport(payload: SubmitReportPayload): Promise<SubmitReportResult> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      apikey: this.anonKey,
    };
    if (!this.anonKey.startsWith('sb_')) {
      headers.Authorization = `Bearer ${this.anonKey}`;
    }

    const response = await fetch(`${this.supabaseUrl}/functions/v1/submit-report`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });

    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) {
      const msg =
        typeof data.error === 'string'
          ? data.error
          : `Submission failed (${response.status}). Please retry or call 112.`;
      const err = new Error(msg) as Error & { status?: number };
      err.status = response.status;
      throw err;
    }

    return data as unknown as SubmitReportResult;
  }

  async trackReport(codeOrToken: string): Promise<TrackedReport | null> {
    const { data, error } = await this.client.rpc('track_report', {
      p_token: codeOrToken.trim(),
    });
    if (error) {
      throw new Error(`Could not look up report status: ${error.message}`);
    }
    return (data as TrackedReport | null) ?? null;
  }

  subscribeToIncidents(onChange: () => void): () => void {
    // Unique channel name per subscriber prevents collision between App and AdminPage.
    const channelName = `public-incidents-live-${++this.channelSeq}`;
    const channel = this.client
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'incidents' },
        () => onChange(),
      )
      .subscribe();

    return () => {
      void this.client.removeChannel(channel);
    };
  }

  async getResponderSession(): Promise<ResponderSession | null> {
    const { data, error } = await this.client.auth.getUser();
    if (error || !data.user) return null;
    return this.resolveSession(data.user);
  }

  async signInResponder(email: string, password: string): Promise<ResponderSession> {
    const { data, error } = await this.client.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error || !data.user) {
      throw new Error(error?.message ?? 'Invalid email or password.');
    }
    const resolved = await this.resolveSession(data.user);
    if (!resolved) throw new Error('Could not establish session.');
    return resolved;
  }

  async signOutResponder(): Promise<void> {
    await this.client.auth.signOut();
  }

  onAuthChange(cb: (session: ResponderSession | null) => void): () => void {
    let cancelled = false;
    const { data } = this.client.auth.onAuthStateChange((_event, session) => {
      const user = session?.user ?? null;
      // Defer Supabase DB queries outside the auth callback to avoid JS v2 auth-lock deadlock.
      window.setTimeout(() => {
        if (cancelled) return;
        void this.resolveSession(user)
          .then((resolved) => {
            if (!cancelled) cb(resolved);
          })
          .catch((err) => {
            console.error('Auth state role resolution failed:', err);
            if (!cancelled) cb(null);
          });
      }, 0);
    });
    return () => {
      cancelled = true;
      data.subscription.unsubscribe();
    };
  }

  async listResponderIncidents(): Promise<ResponderIncident[]> {
    const [pubRes, privRes] = await Promise.all([
      this.client
        .from('incidents_public')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500),
      this.client.from('incidents_private').select('incident_id, exact_lat, exact_lng').limit(500),
    ]);

    if (pubRes.error) {
      throw new Error(`Failed to load incidents: ${pubRes.error.message}`);
    }

    const privMap = new Map<string, IncidentPrivateRow>();
    if (!privRes.error && privRes.data) {
      for (const row of privRes.data as IncidentPrivateRow[]) {
        privMap.set(row.incident_id, row);
      }
    }

    return ((pubRes.data ?? []) as IncidentPublicRow[]).map((row) => {
      const priv = privMap.get(row.id);
      return {
        ...mapIncident(row),
        exactLat: priv?.exact_lat ?? null,
        exactLng: priv?.exact_lng ?? null,
      };
    });
  }

  async listIncidentReports(incidentId: string): Promise<ResponderReport[]> {
    const { data: reports, error } = await this.client
      .from('reports')
      .select(
        'id, tracking_short_code, incident_id, description, language_hint, categories, priority, triage_status, safety_override, created_at',
      )
      .eq('incident_id', incidentId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(`Failed to load linked reports: ${error.message}`);
    }

    const rows = (reports ?? []) as ReportRow[];
    if (rows.length === 0) return [];

    const { data: privRows } = await this.client
      .from('reports_private')
      .select('report_id, exact_lat, exact_lng, phone, photo_path')
      .in(
        'report_id',
        rows.map((r) => r.id),
      );

    const privMap = new Map<string, ReportPrivateRow>();
    for (const p of (privRows ?? []) as ReportPrivateRow[]) {
      privMap.set(p.report_id, p);
    }

    return await Promise.all(
      rows.map(async (r) => {
        const priv = privMap.get(r.id);
        let photoUrl: string | null = null;
        if (priv?.photo_path) {
          const { data: signed } = await this.client.storage
            .from('incident-photos')
            .createSignedUrl(priv.photo_path, 300);
          photoUrl = signed?.signedUrl ?? null;
        }
        return {
          id: r.id,
          trackingShortCode: r.tracking_short_code,
          incidentId: r.incident_id,
          description: r.description,
          languageHint: r.language_hint,
          categories: r.categories ?? [],
          priority: r.priority,
          triageStatus: r.triage_status,
          safetyOverride: Boolean(r.safety_override),
          exactLat: priv?.exact_lat ?? null,
          exactLng: priv?.exact_lng ?? null,
          phone: priv?.phone ?? null,
          photoUrl,
          createdAt: r.created_at,
        };
      }),
    );
  }

  async updateIncidentStatus(incidentId: string, status: IncidentStatus): Promise<void> {
    const { error } = await this.client.rpc('update_incident_status', {
      p_incident_id: incidentId,
      p_status: status,
    });
    if (error) {
      throw new Error(error.message);
    }
  }

  async coordinatorUpdateIncident(
    incidentId: string,
    patch: CoordinatorUpdateInput,
  ): Promise<void> {
    const { error } = await this.client.rpc('coordinator_update_incident', {
      p_incident_id: incidentId,
      p_priority: patch.priority ?? null,
      p_is_verified: patch.isVerified ?? null,
      p_needs_human_review: patch.needsHumanReview ?? null,
      p_categories: patch.categories ?? null,
    });
    if (error) {
      throw new Error(error.message);
    }
  }

  async listAuditLog(): Promise<AuditLogEntry[]> {
    const { data, error } = await this.client
      .from('audit_log')
      .select('id, actor_role, action, entity_type, entity_id, metadata, created_at')
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) {
      return [];
    }
    return ((data ?? []) as AuditLogRow[]).map((row) => ({
      id: row.id,
      actorRole: row.actor_role,
      action: row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      metadata: row.metadata ?? {},
      createdAt: row.created_at,
    }));
  }
}
