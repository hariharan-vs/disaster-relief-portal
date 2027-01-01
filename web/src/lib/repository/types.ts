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

export interface PortalRepository {
  mode: 'supabase' | 'demo';
  listPublicIncidents(): Promise<PublicIncident[]>;
  submitReport(payload: SubmitReportPayload): Promise<SubmitReportResult>;
  trackReport(codeOrToken: string): Promise<TrackedReport | null>;
  subscribeToIncidents(onChange: () => void): () => void;

  // Auth & Responder/Coordinator operations
  getResponderSession(): Promise<ResponderSession | null>;
  signInResponder(email: string, password: string): Promise<ResponderSession>;
  signOutResponder(): Promise<void>;
  onAuthChange(cb: (session: ResponderSession | null) => void): () => void;
  listResponderIncidents(): Promise<ResponderIncident[]>;
  listIncidentReports(incidentId: string): Promise<ResponderReport[]>;
  updateIncidentStatus(incidentId: string, status: IncidentStatus): Promise<void>;
  coordinatorUpdateIncident(incidentId: string, patch: CoordinatorUpdateInput): Promise<void>;
  listAuditLog(): Promise<AuditLogEntry[]>;
}
