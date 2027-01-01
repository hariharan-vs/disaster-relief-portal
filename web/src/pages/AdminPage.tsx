import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  History,
  Lock,
  LogOut,
  MapPin,
  PhoneCall,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { CategoryBadge, PriorityBadge, StatusBadge, VerificationBadge } from '../components/Badges';
import { formatRelativeTime, sortIncidentsByPriority } from '../lib/geo';
import type { PortalRepository } from '../lib/repository/types';
import {
  CATEGORY_META,
  PRIORITY_META,
  STATUS_META,
  type AuditLogEntry,
  type Category,
  type IncidentStatus,
  type Priority,
  type ResponderIncident,
  type ResponderReport,
  type ResponderSession,
} from '../types/portal';

interface AdminPageProps {
  repo: PortalRepository;
  onPublicDataChanged: () => void;
}

type QuickTab = 'all' | 'critical' | 'needs_review' | 'reported' | 'dispatched' | 'resolved';

const ALL_STATUSES: IncidentStatus[] = ['reported', 'dispatched', 'resolved'];
const ALL_PRIORITIES: Priority[] = ['critical', 'high', 'moderate'];
const ALL_CATEGORIES: Category[] = ['rescue', 'medical', 'food_water', 'infrastructure'];

export function AdminPage({ repo, onPublicDataChanged }: AdminPageProps) {
  const [session, setSession] = useState<ResponderSession | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [incidents, setIncidents] = useState<ResponderIncident[]>([]);
  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>([]);
  const [showAudit, setShowAudit] = useState(false);
  const [loading, setLoading] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<QuickTab>('all');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [reportsByIncident, setReportsByIncident] = useState<Record<string, ResponderReport[]>>({});
  const [loadingReportsId, setLoadingReportsId] = useState<string | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);

  const isCoordinator = session?.role === 'coordinator';
  const isResponder = session?.role === 'volunteer' || session?.role === 'coordinator';

  useEffect(() => {
    let active = true;
    void repo
      .getResponderSession()
      .then((s) => {
        if (active) {
          setSession(s);
          setAuthLoading(false);
        }
      })
      .catch((err) => {
        console.error('Failed to restore responder session:', err);
        if (active) {
          setSession(null);
          setAuthLoading(false);
        }
      });
    const unsub = repo.onAuthChange((s) => {
      if (active) {
        setSession(s);
        setAuthLoading(false);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [repo]);

  const loadData = useCallback(async () => {
    if (!isResponder) return;
    setLoading(true);
    try {
      const list = await repo.listResponderIncidents();
      setIncidents(list);
      if (isCoordinator) {
        const logs = await repo.listAuditLog();
        setAuditLog(logs);
      }
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to load responder incidents.',
      });
    } finally {
      setLoading(false);
    }
  }, [repo, isResponder, isCoordinator]);

  useEffect(() => {
    if (!isResponder) return;
    void loadData();
    return repo.subscribeToIncidents(() => {
      void loadData();
    });
  }, [repo, isResponder, loadData]);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSigningIn(true);
    try {
      const s = await repo.signInResponder(email, password);
      setSession(s);
      setPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await repo.signOutResponder();
    setSession(null);
    setIncidents([]);
    setAuditLog([]);
    setReportsByIncident({});
    setExpandedId(null);
    setActionMsg(null);
  };

  const handleStatusChange = async (incidentId: string, nextStatus: IncidentStatus) => {
    setBusyId(incidentId);
    setActionMsg(null);
    try {
      await repo.updateIncidentStatus(incidentId, nextStatus);
      setIncidents((prev) =>
        prev.map((i) => (i.id === incidentId ? { ...i, status: nextStatus } : i)),
      );
      setActionMsg({
        type: 'ok',
        text: `Updated status to ${STATUS_META[nextStatus].label}. Live map synced.`,
      });
      onPublicDataChanged();
      if (isCoordinator) void repo.listAuditLog().then(setAuditLog);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not update status.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleCoordinatorPatch = async (
    incidentId: string,
    patch: {
      priority?: Priority;
      isVerified?: boolean;
      needsHumanReview?: boolean;
      categories?: Category[];
    },
    successText: string,
  ) => {
    setBusyId(incidentId);
    setActionMsg(null);
    try {
      await repo.coordinatorUpdateIncident(incidentId, patch);
      setIncidents((prev) =>
        prev.map((inc) =>
          inc.id === incidentId
            ? {
                ...inc,
                priority: patch.priority ?? inc.priority,
                isVerified: patch.isVerified ?? inc.isVerified,
                needsHumanReview: patch.needsHumanReview ?? inc.needsHumanReview,
                categories: patch.categories ?? inc.categories,
              }
            : inc,
        ),
      );
      setActionMsg({ type: 'ok', text: successText });
      onPublicDataChanged();
      void repo.listAuditLog().then(setAuditLog);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not update incident.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const toggleExpandReports = async (incidentId: string) => {
    if (expandedId === incidentId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(incidentId);
    if (reportsByIncident[incidentId]) return;
    setLoadingReportsId(incidentId);
    try {
      const list = await repo.listIncidentReports(incidentId);
      setReportsByIncident((prev) => ({ ...prev, [incidentId]: list }));
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not load linked reports.',
      });
    } finally {
      setLoadingReportsId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = incidents.filter((inc) => {
      if (activeTab === 'critical' && (inc.priority !== 'critical' || inc.status === 'resolved')) {
        return false;
      }
      if (activeTab === 'needs_review' && !inc.needsHumanReview) return false;
      if (activeTab === 'reported' && inc.status !== 'reported') return false;
      if (activeTab === 'dispatched' && inc.status !== 'dispatched') return false;
      if (activeTab === 'resolved' && inc.status !== 'resolved') return false;
      if (q) {
        const hay = `${inc.areaLabel} ${inc.primarySummaryRedacted} ${inc.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return sortIncidentsByPriority(list) as ResponderIncident[];
  }, [incidents, activeTab, search]);

  if (authLoading) {
    return (
      <div className="mx-auto max-w-md px-4 py-12 text-center text-sm text-slate-600">
        Checking responder session…
      </div>
    );
  }

  if (!session) {
    return (
      <div className="mx-auto max-w-md px-4 py-8 pb-24 md:pb-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2.5 text-slate-900">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
              <Lock className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 id="main-heading" tabIndex={-1} className="text-xl font-bold">
                Responder Sign In
              </h1>
              <p className="text-xs text-slate-600">Volunteers &amp; Coordinators only</p>
            </div>
          </div>

          {repo.mode === 'demo' && (
            <p className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
              Admin sign-in requires live Supabase credentials configured in <code>web/.env</code>.
            </p>
          )}

          <form onSubmit={handleSignIn} className="mt-5 space-y-4">
            <div>
              <label htmlFor="admin-email" className="block text-sm font-bold text-slate-900">
                Email
              </label>
              <input
                id="admin-email"
                name="email"
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 min-h-[48px] w-full rounded-lg border border-slate-400 bg-white px-3 text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="admin-password" className="block text-sm font-bold text-slate-900">
                Password
              </label>
              <div className="relative mt-1">
                <input
                  id="admin-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="min-h-[48px] w-full rounded-lg border border-slate-400 bg-white pl-3 pr-12 text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {authError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-xs font-medium text-red-900"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={signingIn}
              className="inline-flex min-h-[48px] w-full items-center justify-center rounded-lg bg-slate-900 px-4 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {signingIn ? 'Signing in…' : 'Sign In'}
            </button>
          </form>

          <p className="mt-5 border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-600">
            Accounts are provisioned by the project admin in{' '}
            <strong>Supabase Dashboard → Authentication → Users</strong>, then assigned a{' '}
            <code>volunteer</code> or <code>coordinator</code> role in <code>public.user_roles</code>.
          </p>
        </div>
      </div>
    );
  }

  if (!isResponder) {
    const grantSql = `INSERT INTO public.user_roles (user_id, role)\nVALUES ('${session.userId}', 'coordinator')\nON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role;`;
    return (
      <div className="mx-auto max-w-xl px-4 py-8 pb-24 md:pb-12">
        <div className="rounded-2xl border border-amber-300 bg-white p-6 shadow-sm">
          <h1 id="main-heading" tabIndex={-1} className="text-xl font-bold text-slate-900">
            No Responder Role Assigned
          </h1>
          <p className="mt-2 text-sm text-slate-700">
            Signed in as <strong>{session.email}</strong>, but this user does not yet have a{' '}
            <code>volunteer</code> or <code>coordinator</code> role in <code>public.user_roles</code>.
          </p>

          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Grant coordinator access (run in Supabase SQL Editor)
              </span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(grantSql);
                  setCopiedUid(true);
                  window.setTimeout(() => setCopiedUid(false), 2000);
                }}
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{copiedUid ? 'Copied!' : 'Copy SQL'}</span>
              </button>
            </div>
            <pre className="mt-2 overflow-x-auto rounded bg-slate-900 p-3 text-xs text-slate-100">
              {grantSql}
            </pre>
          </div>

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>I Ran the SQL — Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const tabs: Array<{ id: QuickTab; label: string }> = [
    { id: 'all', label: `All (${incidents.length})` },
    {
      id: 'critical',
      label: `Critical (${incidents.filter((i) => i.priority === 'critical' && i.status !== 'resolved').length})`,
    },
    { id: 'needs_review', label: `Needs Review (${incidents.filter((i) => i.needsHumanReview).length})` },
    { id: 'reported', label: `Reported (${incidents.filter((i) => i.status === 'reported').length})` },
    { id: 'dispatched', label: `Dispatched (${incidents.filter((i) => i.status === 'dispatched').length})` },
    { id: 'resolved', label: `Resolved (${incidents.filter((i) => i.status === 'resolved').length})` },
  ];

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 pb-24 md:pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 id="main-heading" tabIndex={-1} className="text-2xl font-bold text-slate-900">
              Responder Console
            </h1>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide ${
                isCoordinator
                  ? 'bg-purple-100 text-purple-900 border border-purple-300'
                  : 'bg-blue-100 text-blue-900 border border-blue-300'
              }`}
            >
              {session.role}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            Signed in as <strong>{session.email}</strong> · Changes sync immediately to the live map.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {actionMsg && (
        <div
          role={actionMsg.type === 'err' ? 'alert' : 'status'}
          className={`mt-4 flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-semibold ${
            actionMsg.type === 'ok'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
              : 'border-red-300 bg-red-50 text-red-900'
          }`}
        >
          {actionMsg.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
          )}
          <span>{actionMsg.text}</span>
        </div>
      )}

      {/* Search + quick filter tabs */}
      <search className="mt-5 space-y-3">
        <div className="relative max-w-md">
          <label htmlFor="admin-search" className="visually-hidden">
            Search incidents
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
            aria-hidden="true"
          />
          <input
            id="admin-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search area, text, or ID…"
            autoCorrect="off"
            spellCheck={false}
            className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm"
          />
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick status filters">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              aria-pressed={activeTab === tab.id}
              className={`min-h-[36px] rounded-lg border px-3 text-xs font-semibold tabular-nums transition-colors ${
                activeTab === tab.id
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </search>

      {/* Incident action list */}
      <ul className="mt-5 space-y-3 list-none p-0 m-0" role="list">
        {filtered.map((inc) => {
          const isBusy = busyId === inc.id;
          const isExpanded = expandedId === inc.id;
          const linkedReports = reportsByIncident[inc.id] ?? [];
          const hasExact = inc.exactLat !== null && inc.exactLng !== null;

          return (
            <li
              key={inc.id}
              className={`rounded-xl border border-slate-200 border-l-4 bg-white p-4 shadow-sm ${
                inc.status === 'resolved'
                  ? 'border-l-emerald-600'
                  : PRIORITY_META[inc.priority].borderClass
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900">{inc.areaLabel}</h2>
                    <PriorityBadge priority={inc.priority} />
                    <StatusBadge status={inc.status} />
                    <VerificationBadge
                      isVerified={inc.isVerified}
                      needsHumanReview={inc.needsHumanReview}
                      safetyOverride={inc.safetyOverride}
                    />
                  </div>
                  <p className="mt-1.5 text-sm text-slate-800">{inc.primarySummaryRedacted}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {inc.categories.map((c) => (
                      <CategoryBadge key={c} category={c} />
                    ))}
                    <span className="text-xs text-slate-500 tabular-nums">
                      · {inc.reportCount} report{inc.reportCount === 1 ? '' : 's'} ·{' '}
                      {formatRelativeTime(inc.createdAt)}
                    </span>
                  </div>
                </div>

                {hasExact && (
                  <a
                    href={`https://www.google.com/maps?q=${inc.exactLat},${inc.exactLng}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-900 hover:bg-blue-100 tabular-nums"
                  >
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {inc.exactLat!.toFixed(5)}, {inc.exactLng!.toFixed(5)}
                    </span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </div>

              {/* Status transition controls (Volunteer + Coordinator) */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Status:
                  </span>
                  {ALL_STATUSES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={isBusy || inc.status === st}
                      aria-pressed={inc.status === st}
                      onClick={() => void handleStatusChange(inc.id, st)}
                      className={`min-h-[36px] rounded-md border px-3 text-xs font-bold transition-colors disabled:cursor-default ${
                        inc.status === st
                          ? 'border-blue-800 bg-blue-700 text-white'
                          : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      {STATUS_META[st].label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => void toggleExpandReports(inc.id)}
                  aria-expanded={isExpanded}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                >
                  <span>Private Details &amp; Reports</span>
                  {isExpanded ? (
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>

              {/* Coordinator-only override controls */}
              {isCoordinator && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2.5 border border-slate-200">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-purple-900">
                    Coordinator:
                  </span>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      void handleCoordinatorPatch(
                        inc.id,
                        { isVerified: !inc.isVerified },
                        !inc.isVerified ? 'Marked as Verified.' : 'Removed verification flag.',
                      )
                    }
                    className={`inline-flex min-h-[34px] items-center gap-1 rounded border px-2.5 text-xs font-semibold ${
                      inc.isVerified
                        ? 'border-emerald-300 bg-emerald-100 text-emerald-950'
                        : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{inc.isVerified ? 'Verified' : 'Verify'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      void handleCoordinatorPatch(
                        inc.id,
                        { needsHumanReview: !inc.needsHumanReview },
                        !inc.needsHumanReview
                          ? 'Flagged for human review.'
                          : 'Cleared human review flag.',
                      )
                    }
                    className={`min-h-[34px] rounded border px-2.5 text-xs font-semibold ${
                      inc.needsHumanReview
                        ? 'border-violet-300 bg-violet-100 text-violet-950'
                        : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    {inc.needsHumanReview ? 'Clear Review Flag' : 'Flag for Review'}
                  </button>

                  <div className="flex items-center gap-1">
                    <label htmlFor={`prio-${inc.id}`} className="text-[11px] font-semibold text-slate-600">
                      Priority:
                    </label>
                    <select
                      id={`prio-${inc.id}`}
                      disabled={isBusy}
                      value={inc.priority}
                      onChange={(e) =>
                        void handleCoordinatorPatch(
                          inc.id,
                          { priority: e.target.value as Priority },
                          `Priority updated to ${e.target.value.toUpperCase()}.`,
                        )
                      }
                      className="min-h-[34px] rounded border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-900"
                    >
                      {ALL_PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {PRIORITY_META[p].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    {ALL_CATEGORIES.map((c) => {
                      const active = inc.categories.includes(c);
                      return (
                        <button
                          key={c}
                          type="button"
                          disabled={isBusy}
                          aria-pressed={active}
                          onClick={() => {
                            const next = active
                              ? inc.categories.filter((x) => x !== c)
                              : [...inc.categories, c];
                            void handleCoordinatorPatch(
                              inc.id,
                              { categories: next },
                              'Categories updated.',
                            );
                          }}
                          className={`min-h-[30px] rounded border px-2 text-[11px] font-semibold ${
                            active
                              ? 'border-blue-800 bg-blue-700 text-white'
                              : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {CATEGORY_META[c].short}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Expanded private details & linked reports */}
              {isExpanded && (
                <div className="mt-3 border-t border-slate-200 pt-3">
                  {loadingReportsId === inc.id ? (
                    <p className="text-xs text-slate-600">Loading private report details…</p>
                  ) : linkedReports.length === 0 ? (
                    <p className="text-xs text-slate-600">
                      No individual report rows linked to this seeded incident yet.
                    </p>
                  ) : (
                    <ul className="space-y-2.5 list-none p-0 m-0" role="list">
                      {linkedReports.map((rep) => (
                        <li
                          key={rep.id}
                          className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono font-bold text-slate-900">
                              {rep.trackingShortCode}
                            </span>
                            <span className="text-slate-500 tabular-nums">
                              {formatRelativeTime(rep.createdAt)} · lang: {rep.languageHint}
                            </span>
                          </div>
                          <p className="mt-1.5 text-sm text-slate-900">{rep.description}</p>
                          <div className="mt-2 flex flex-wrap items-center gap-3">
                            {rep.phone ? (
                              <a
                                href={`tel:${rep.phone.replace(/[^\d+]/g, '')}`}
                                className="inline-flex items-center gap-1 font-semibold text-emerald-800 hover:underline tabular-nums"
                              >
                                <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{rep.phone}</span>
                              </a>
                            ) : (
                              <span className="text-slate-500">No callback phone provided</span>
                            )}
                            {rep.exactLat !== null && rep.exactLng !== null && (
                              <span className="text-slate-700 tabular-nums">
                                Exact: {rep.exactLat.toFixed(5)}, {rep.exactLng.toFixed(5)}
                              </span>
                            )}
                          </div>
                          {rep.photoUrl && (
                            <a
                              href={rep.photoUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-2 inline-block"
                            >
                              <img
                                src={rep.photoUrl}
                                alt={`Uploaded photo for ${rep.trackingShortCode}`}
                                className="max-h-48 rounded-lg border border-slate-300 object-cover"
                              />
                            </a>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {/* Coordinator Audit Log */}
      {isCoordinator && (
        <section className="mt-8 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <button
            type="button"
            onClick={() => setShowAudit((v) => !v)}
            aria-expanded={showAudit}
            className="flex w-full items-center justify-between text-left"
          >
            <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
              <History className="h-4 w-4" aria-hidden="true" />
              <span>Audit Log ({auditLog.length} recent)</span>
            </span>
            {showAudit ? (
              <ChevronUp className="h-4 w-4 text-slate-500" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-500" aria-hidden="true" />
            )}
          </button>

          {showAudit && (
            <div className="mt-3 overflow-x-auto">
              {auditLog.length === 0 ? (
                <p className="text-xs text-slate-600">No actions logged yet.</p>
              ) : (
                <table className="w-full text-left text-xs border-collapse">
                  <caption className="visually-hidden">Recent coordinator and volunteer actions</caption>
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-600">
                      <th scope="col" className="py-2 pr-3 font-semibold">Time</th>
                      <th scope="col" className="py-2 pr-3 font-semibold">Role</th>
                      <th scope="col" className="py-2 pr-3 font-semibold">Action</th>
                      <th scope="col" className="py-2 font-semibold">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {auditLog.map((entry) => (
                      <tr key={entry.id}>
                        <td className="py-2 pr-3 text-slate-500 tabular-nums whitespace-nowrap">
                          {formatRelativeTime(entry.createdAt)}
                        </td>
                        <td className="py-2 pr-3 font-semibold text-slate-800">
                          {entry.actorRole ?? 'system'}
                        </td>
                        <td className="py-2 pr-3 font-mono text-slate-700">{entry.action}</td>
                        <td className="py-2 font-mono text-[11px] text-slate-600">
                          {JSON.stringify(entry.metadata)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
