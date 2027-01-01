import { useMemo, useState } from 'react';
import { List, Map as MapIcon, PlusCircle, RefreshCw, Radio } from 'lucide-react';
import { CommandMap } from '../components/CommandMap';
import { FilterBar } from '../components/FilterBar';
import { IncidentList } from '../components/IncidentList';
import { sortIncidentsByPriority } from '../lib/geo';
import type { IncidentFilters, PublicIncident } from '../types/portal';

interface MapPageProps {
  incidents: PublicIncident[];
  loading: boolean;
  error: string | null;
  lastUpdated: Date | null;
  onRefresh: () => void;
  onNavigateReport: () => void;
}

const DEFAULT_FILTERS: IncidentFilters = {
  categories: [],
  priorities: [],
  statuses: [],
  verification: 'all',
  searchQuery: '',
};

export function MapPage({
  incidents,
  loading,
  error,
  lastUpdated,
  onRefresh,
  onNavigateReport,
}: MapPageProps) {
  const [filters, setFilters] = useState<IncidentFilters>(DEFAULT_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<'map' | 'list'>('map');

  const counts = useMemo(() => {
    const active = incidents.filter((i) => i.status !== 'resolved');
    return {
      active: active.length,
      critical: active.filter((i) => i.priority === 'critical').length,
      dispatched: incidents.filter((i) => i.status === 'dispatched').length,
      review: active.filter((i) => i.needsHumanReview).length,
      resolved: incidents.filter((i) => i.status === 'resolved').length,
    };
  }, [incidents]);

  const filteredIncidents = useMemo(() => {
    const q = filters.searchQuery.trim().toLowerCase();
    const list = incidents.filter((inc) => {
      if (filters.priorities.length > 0 && !filters.priorities.includes(inc.priority)) return false;
      if (filters.statuses.length > 0 && !filters.statuses.includes(inc.status)) return false;
      if (
        filters.categories.length > 0 &&
        !filters.categories.some((c) => inc.categories.includes(c))
      ) {
        return false;
      }
      if (filters.verification === 'verified' && !inc.isVerified) return false;
      if (filters.verification === 'unverified' && inc.isVerified) return false;
      if (filters.verification === 'needs_review' && !inc.needsHumanReview) return false;
      if (q) {
        const hay = `${inc.areaLabel} ${inc.primarySummaryRedacted}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return sortIncidentsByPriority(list);
  }, [incidents, filters]);

  const handleSelectFromList = (id: string) => {
    setSelectedId(id);
    setMobileView('map');
  };

  return (
    <div className="flex flex-1 flex-col min-h-0">
      <div className="border-b border-slate-200 bg-white px-4 py-2.5">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 id="main-heading" tabIndex={-1} className="text-base font-bold text-slate-900 sm:text-lg">
              Live Command Map
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 border border-emerald-200">
              <Radio className="h-3 w-3 animate-pulse" aria-hidden="true" />
              <span>Live</span>
            </span>
            {lastUpdated && (
              <span className="text-[11px] text-slate-500 tabular-nums">
                Updated {lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold tabular-nums">
            <span className="rounded-md bg-slate-100 px-2.5 py-1 text-slate-800">
              Active: {counts.active}
            </span>
            <span className="rounded-md bg-red-100 px-2.5 py-1 text-red-900">
              Critical: {counts.critical}
            </span>
            <span className="rounded-md bg-blue-100 px-2.5 py-1 text-blue-900">
              Dispatched: {counts.dispatched}
            </span>
            <span className="rounded-md bg-violet-100 px-2.5 py-1 text-violet-900">
              Review: {counts.review}
            </span>
            <span className="hidden rounded-md bg-emerald-100 px-2.5 py-1 text-emerald-900 sm:inline">
              Resolved: {counts.resolved}
            </span>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              aria-label="Refresh incidents"
              className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div role="alert" className="border-b border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-900">
          {error}
        </div>
      )}

      {/* Mobile Map/List switcher */}
      <div className="flex border-b border-slate-200 bg-white md:hidden" role="group" aria-label="View mode">
        <button
          type="button"
          onClick={() => setMobileView('map')}
          aria-pressed={mobileView === 'map'}
          className={`flex flex-1 min-h-[44px] items-center justify-center gap-1.5 text-sm font-semibold border-b-2 ${
            mobileView === 'map'
              ? 'border-blue-700 text-blue-800 bg-blue-50/50'
              : 'border-transparent text-slate-600'
          }`}
        >
          <MapIcon className="h-4 w-4" aria-hidden="true" />
          <span>Map</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileView('list')}
          aria-pressed={mobileView === 'list'}
          className={`flex flex-1 min-h-[44px] items-center justify-center gap-1.5 text-sm font-semibold border-b-2 ${
            mobileView === 'list'
              ? 'border-blue-700 text-blue-800 bg-blue-50/50'
              : 'border-transparent text-slate-600'
          }`}
        >
          <List className="h-4 w-4" aria-hidden="true" />
          <span>Priority List ({filteredIncidents.length})</span>
        </button>
      </div>

      {/* Desktop Split / Mobile Toggle Layout */}
      <div className="mx-auto grid w-full max-w-[1440px] flex-1 min-h-0 grid-cols-1 md:grid-cols-[400px_1fr] md:overflow-hidden">
        <section
          aria-label="Priority-ranked incidents"
          className={`flex min-h-0 flex-col border-r border-slate-200 bg-white md:overflow-hidden ${
            mobileView === 'list' ? 'flex pb-16 md:pb-0' : 'hidden md:flex'
          }`}
        >
          <FilterBar
            filters={filters}
            totalCount={incidents.length}
            filteredCount={filteredIncidents.length}
            onChange={setFilters}
            onReset={() => setFilters(DEFAULT_FILTERS)}
          />
          <div className="scrollable-region flex-1 min-h-0">
            {loading && incidents.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-600">Loading incidents…</p>
            ) : (
              <IncidentList
                incidents={filteredIncidents}
                selectedId={selectedId}
                onSelect={handleSelectFromList}
              />
            )}
          </div>
        </section>

        <section
          aria-label="Emergency map"
          className={`relative min-h-[calc(100dvh-290px)] md:min-h-0 md:h-full ${
            mobileView === 'map' ? 'block' : 'hidden md:block'
          }`}
        >
          <CommandMap
            incidents={filteredIncidents}
            selectedId={selectedId}
            onSelect={setSelectedId}
          />

          <button
            type="button"
            onClick={onNavigateReport}
            className="fixed bottom-[70px] right-4 z-[450] inline-flex min-h-[46px] items-center gap-2 rounded-full bg-red-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg hover:bg-red-700 transition-colors md:absolute md:bottom-4 md:right-4 md:min-h-[48px] md:px-5 md:py-3"
          >
            <PlusCircle className="h-5 w-5" aria-hidden="true" />
            <span>Report Emergency</span>
          </button>
        </section>
      </div>
    </div>
  );
}
