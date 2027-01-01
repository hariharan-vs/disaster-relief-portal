import type {
  PublicIncident,
  SubmitReportPayload,
  SubmitReportResult,
  TrackedReport,
} from '../../types/portal';

export interface PortalRepository {
  mode: 'supabase' | 'demo';
  listPublicIncidents(): Promise<PublicIncident[]>;
  submitReport(payload: SubmitReportPayload): Promise<SubmitReportResult>;
  trackReport(codeOrToken: string): Promise<TrackedReport | null>;
  subscribeToIncidents(onChange: () => void): () => void;
}
