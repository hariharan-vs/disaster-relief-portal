import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  Category,
  IncidentStatus,
  Priority,
  PublicIncident,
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

  constructor(supabaseUrl: string, anonKey: string) {
    this.supabaseUrl = supabaseUrl.replace(/\/$/, '');
    this.anonKey = anonKey;
    this.client = createClient(this.supabaseUrl, this.anonKey);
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
    // Only send Authorization Bearer for legacy JWT keys; opaque sb_publishable_ keys go via apikey.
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
    const channel = this.client
      .channel('public-incidents-live')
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
}
