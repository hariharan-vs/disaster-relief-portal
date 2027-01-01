import { Layers, Clock, MapPin } from 'lucide-react';
import { formatRelativeTime } from '../lib/geo';
import { PRIORITY_META, type PublicIncident } from '../types/portal';
import { CategoryBadge, PriorityBadge, StatusBadge, VerificationBadge } from './Badges';

interface IncidentListProps {
  incidents: PublicIncident[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function IncidentList({ incidents, selectedId, onSelect }: IncidentListProps) {
  if (incidents.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-8 text-center text-sm text-slate-600">
        <MapPin className="mb-2 h-8 w-8 text-slate-400" aria-hidden="true" />
        <p className="font-semibold text-slate-800">No matching incidents</p>
        <p className="mt-1 text-xs">Try clearing filters or broadening your search.</p>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-slate-200 m-0 p-0 list-none" role="list">
      {incidents.map((incident) => {
        const isSelected = incident.id === selectedId;
        const borderAccent =
          incident.status === 'resolved'
            ? 'border-l-emerald-600'
            : PRIORITY_META[incident.priority].borderClass;

        return (
          <li key={incident.id}>
            <button
              type="button"
              onClick={() => onSelect(incident.id)}
              aria-pressed={isSelected}
              className={`w-full text-left border-l-4 p-3.5 transition-colors hover:bg-slate-50 ${borderAccent} ${
                isSelected ? 'bg-blue-50/80' : 'bg-white'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-sm font-bold text-slate-900">{incident.areaLabel}</span>
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-600 tabular-nums">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  <span>{formatRelativeTime(incident.createdAt)}</span>
                </span>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                <PriorityBadge priority={incident.priority} />
                <StatusBadge status={incident.status} />
                <VerificationBadge
                  isVerified={incident.isVerified}
                  needsHumanReview={incident.needsHumanReview}
                  safetyOverride={incident.safetyOverride}
                />
              </div>

              <p className="mt-2 text-xs leading-relaxed text-slate-700 line-clamp-2">
                {incident.primarySummaryRedacted}
              </p>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex flex-wrap gap-1">
                  {incident.categories.length > 0 ? (
                    incident.categories.map((cat) => <CategoryBadge key={cat} category={cat} />)
                  ) : (
                    <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      Pending triage
                    </span>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 tabular-nums">
                  <Layers className="h-3 w-3" aria-hidden="true" />
                  <span>
                    {incident.reportCount} {incident.reportCount === 1 ? 'report' : 'reports'}
                  </span>
                </span>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
