import {
  AlertOctagon,
  AlertTriangle,
  Info,
  CheckCircle2,
  ShieldCheck,
  Clock,
  Eye,
  LifeBuoy,
  HeartPulse,
  Droplets,
  Zap,
  ShieldAlert,
} from 'lucide-react';
import {
  CATEGORY_META,
  PRIORITY_META,
  STATUS_META,
  type Category,
  type IncidentStatus,
  type Priority,
} from '../types/portal';

export function PriorityBadge({ priority }: { priority: Priority }) {
  const meta = PRIORITY_META[priority];
  const Icon =
    priority === 'critical' ? AlertOctagon : priority === 'high' ? AlertTriangle : Info;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${meta.badgeClass}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}

export function StatusBadge({ status }: { status: IncidentStatus }) {
  const meta = STATUS_META[status];
  const Icon = status === 'resolved' ? CheckCircle2 : status === 'dispatched' ? Clock : AlertTriangle;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}

export function CategoryBadge({ category }: { category: Category }) {
  const meta = CATEGORY_META[category];
  const Icon =
    category === 'rescue'
      ? LifeBuoy
      : category === 'medical'
        ? HeartPulse
        : category === 'food_water'
          ? Droplets
          : Zap;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold ${meta.bgClass} ${meta.colorClass}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{meta.short}</span>
    </span>
  );
}

export function VerificationBadge({
  isVerified,
  needsHumanReview,
  safetyOverride,
}: {
  isVerified: boolean;
  needsHumanReview: boolean;
  safetyOverride?: boolean;
}) {
  return (
    <>
      {isVerified && (
        <span className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
          <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Verified</span>
        </span>
      )}
      {needsHumanReview && (
        <span className="inline-flex items-center gap-1 rounded border border-violet-300 bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-900">
          <Eye className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Needs Review</span>
        </span>
      )}
      {safetyOverride && (
        <span className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-900">
          <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Life-Threat Rule</span>
        </span>
      )}
    </>
  );
}
