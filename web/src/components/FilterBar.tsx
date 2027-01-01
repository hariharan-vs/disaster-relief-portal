import { useState } from 'react';
import { Filter, RotateCcw, Search, ChevronDown, ChevronUp } from 'lucide-react';
import {
  CATEGORY_META,
  PRIORITY_META,
  STATUS_META,
  type Category,
  type IncidentFilters,
  type IncidentStatus,
  type Priority,
  type VerificationFilter,
} from '../types/portal';

interface FilterBarProps {
  filters: IncidentFilters;
  totalCount: number;
  filteredCount: number;
  onChange: (next: IncidentFilters) => void;
  onReset: () => void;
}

const ALL_CATEGORIES: Category[] = ['rescue', 'medical', 'food_water', 'infrastructure'];
const ALL_PRIORITIES: Priority[] = ['critical', 'high', 'moderate'];
const ALL_STATUSES: IncidentStatus[] = ['reported', 'dispatched', 'resolved'];

function toggleValue<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

export function FilterBar({
  filters,
  totalCount,
  filteredCount,
  onChange,
  onReset,
}: FilterBarProps) {
  const [expanded, setExpanded] = useState(false);

  const activeCount =
    filters.categories.length +
    filters.priorities.length +
    filters.statuses.length +
    (filters.verification !== 'all' ? 1 : 0) +
    (filters.searchQuery.trim() ? 1 : 0);

  return (
    <search aria-label="Filter incidents" className="border-b border-slate-200 bg-white p-3">
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <label htmlFor="incident-search" className="visually-hidden">
            Search incidents by area or description
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
            aria-hidden="true"
          />
          <input
            id="incident-search"
            type="search"
            value={filters.searchQuery}
            onChange={(e) => onChange({ ...filters, searchQuery: e.target.value })}
            placeholder="Search area or text…"
            autoCorrect="off"
            spellCheck={false}
            className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-500"
          />
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-controls="advanced-filters"
          className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
        >
          <Filter className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Filters{activeCount > 0 ? ` (${activeCount})` : ''}</span>
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      <div className="mt-2 flex items-center justify-between text-xs text-slate-600 tabular-nums">
        <span aria-live="polite">
          Showing <strong className="text-slate-900">{filteredCount}</strong> of {totalCount} incidents
        </span>
        {activeCount > 0 && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Reset</span>
          </button>
        )}
      </div>

      {expanded && (
        <div id="advanced-filters" className="mt-3 space-y-3 border-t border-slate-100 pt-3">
          <fieldset className="border-0 p-0 m-0">
            <legend className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-600">
              Priority
            </legend>
            <div className="flex flex-wrap gap-1.5">
              {ALL_PRIORITIES.map((p) => (
                <label
                  key={p}
                  className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 has-[:checked]:border-slate-900 has-[:checked]:bg-slate-900 has-[:checked]:text-white"
                >
                  <input
                    type="checkbox"
                    checked={filters.priorities.includes(p)}
                    onChange={() =>
                      onChange({ ...filters, priorities: toggleValue(filters.priorities, p) })
                    }
                    className="visually-hidden"
                  />
                  <span>{PRIORITY_META[p].label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="border-0 p-0 m-0">
            <legend className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-600">
              Category
            </legend>
            <div className="flex flex-wrap gap-1.5">
              {ALL_CATEGORIES.map((c) => (
                <label
                  key={c}
                  className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 has-[:checked]:border-blue-800 has-[:checked]:bg-blue-700 has-[:checked]:text-white"
                >
                  <input
                    type="checkbox"
                    checked={filters.categories.includes(c)}
                    onChange={() =>
                      onChange({ ...filters, categories: toggleValue(filters.categories, c) })
                    }
                    className="visually-hidden"
                  />
                  <span>{CATEGORY_META[c].short}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="border-0 p-0 m-0">
            <legend className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-600">
              Status
            </legend>
            <div className="flex flex-wrap gap-1.5">
              {ALL_STATUSES.map((s) => (
                <label
                  key={s}
                  className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 has-[:checked]:border-emerald-800 has-[:checked]:bg-emerald-700 has-[:checked]:text-white"
                >
                  <input
                    type="checkbox"
                    checked={filters.statuses.includes(s)}
                    onChange={() =>
                      onChange({ ...filters, statuses: toggleValue(filters.statuses, s) })
                    }
                    className="visually-hidden"
                  />
                  <span>{STATUS_META[s].label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="border-0 p-0 m-0">
            <legend className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-600">
              Verification
            </legend>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['all', 'All'],
                  ['verified', 'Verified'],
                  ['unverified', 'Unverified'],
                  ['needs_review', 'Needs Review'],
                ] as Array<[VerificationFilter, string]>
              ).map(([value, label]) => (
                <label
                  key={value}
                  className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 has-[:checked]:border-violet-800 has-[:checked]:bg-violet-700 has-[:checked]:text-white"
                >
                  <input
                    type="radio"
                    name="verification-filter"
                    value={value}
                    checked={filters.verification === value}
                    onChange={() => onChange({ ...filters, verification: value })}
                    className="visually-hidden"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      )}
    </search>
  );
}
