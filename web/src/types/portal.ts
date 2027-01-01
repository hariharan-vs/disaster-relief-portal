export type Category = 'rescue' | 'medical' | 'food_water' | 'infrastructure';
export type Priority = 'critical' | 'high' | 'moderate';
export type IncidentStatus = 'reported' | 'dispatched' | 'resolved';
export type TriageStatus = 'pending' | 'completed' | 'needs_review' | 'ai_failed';
export type LanguageHint = 'en' | 'ta' | 'tanglish' | 'mixed';
export type VerificationFilter = 'all' | 'verified' | 'unverified' | 'needs_review';
export type AppRole = 'volunteer' | 'coordinator';

export interface ResponderSession {
  userId: string;
  email: string;
  role: AppRole | null;
}

export interface ResponderIncident extends PublicIncident {
  exactLat: number | null;
  exactLng: number | null;
}

export interface ResponderReport {
  id: string;
  trackingShortCode: string;
  incidentId: string;
  description: string;
  languageHint: LanguageHint;
  categories: Category[];
  priority: Priority;
  triageStatus: TriageStatus;
  safetyOverride: boolean;
  exactLat: number | null;
  exactLng: number | null;
  phone: string | null;
  photoUrl: string | null;
  createdAt: string;
}

export interface CoordinatorUpdateInput {
  priority?: Priority;
  isVerified?: boolean;
  needsHumanReview?: boolean;
  categories?: Category[];
}

export interface AuditLogEntry {
  id: number;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface PublicIncident {
  id: string;
  status: IncidentStatus;
  priority: Priority;
  categories: Category[];
  isVerified: boolean;
  needsHumanReview: boolean;
  safetyOverride: boolean;
  triageStatus: TriageStatus;
  aiConfidence: number | null;
  reportCount: number;
  approxLat: number;
  approxLng: number;
  areaLabel: string;
  primarySummaryRedacted: string;
  createdAt: string;
  updatedAt: string;
}

export interface SubmitReportPayload {
  clientSubmissionId: string;
  description: string;
  languageHint: LanguageHint;
  categories: Category[];
  lat: number;
  lng: number;
  phone?: string;
  photoBase64?: string | null;
}

export interface SubmitReportResult {
  deduplicated: boolean;
  reportId: string;
  incidentId: string;
  trackingShortCode: string;
  trackingToken?: string;
  status: IncidentStatus;
  priority: Priority;
  categories: Category[];
  areaLabel: string;
  approxLat: number;
  approxLng: number;
  createdAt: string;
}

export interface TrackedReport {
  trackingShortCode: string;
  incidentId: string;
  status: IncidentStatus;
  priority: Priority;
  categories: Category[];
  isVerified: boolean;
  needsHumanReview: boolean;
  triageStatus: TriageStatus;
  safetyOverride: boolean;
  reportCount: number;
  areaLabel: string;
  summaryRedacted: string;
  submittedAt: string;
  updatedAt: string;
}

export interface SavedSubmissionRef {
  trackingShortCode: string;
  trackingToken?: string;
  areaLabel: string;
  submittedAt: string;
  summarySnippet: string;
}

export interface IncidentFilters {
  categories: Category[];
  priorities: Priority[];
  statuses: IncidentStatus[];
  verification: VerificationFilter;
  searchQuery: string;
}

export const CATEGORY_META: Record<Category, { label: string; short: string; colorClass: string; bgClass: string }> = {
  rescue: { label: 'Rescue', short: 'Rescue', colorClass: 'text-red-800', bgClass: 'bg-red-100 border-red-200' },
  medical: { label: 'Medical', short: 'Medical', colorClass: 'text-rose-800', bgClass: 'bg-rose-100 border-rose-200' },
  food_water: { label: 'Food & Water', short: 'Food/Water', colorClass: 'text-sky-800', bgClass: 'bg-sky-100 border-sky-200' },
  infrastructure: { label: 'Infrastructure', short: 'Infra', colorClass: 'text-amber-900', bgClass: 'bg-amber-100 border-amber-200' },
};

export const PRIORITY_META: Record<
  Priority,
  { label: string; rank: number; hex: string; badgeClass: string; borderClass: string }
> = {
  critical: {
    label: 'Critical',
    rank: 0,
    hex: '#dc2626',
    badgeClass: 'bg-red-600 text-white border-red-700',
    borderClass: 'border-l-red-600',
  },
  high: {
    label: 'High',
    rank: 1,
    hex: '#ea580c',
    badgeClass: 'bg-orange-600 text-white border-orange-700',
    borderClass: 'border-l-orange-500',
  },
  moderate: {
    label: 'Moderate',
    rank: 2,
    hex: '#b45309',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
    borderClass: 'border-l-amber-500',
  },
};

export const STATUS_META: Record<IncidentStatus, { label: string; badgeClass: string }> = {
  reported: { label: 'Reported', badgeClass: 'bg-slate-100 text-slate-800 border-slate-300' },
  dispatched: { label: 'Dispatched', badgeClass: 'bg-blue-100 text-blue-900 border-blue-300' },
  resolved: { label: 'Resolved', badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
};
