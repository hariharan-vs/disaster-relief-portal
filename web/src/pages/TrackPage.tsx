import { useCallback, useEffect, useState } from 'react';
import { Search, CheckCircle2, Clock, AlertTriangle, Layers, Shield, AlertCircle } from 'lucide-react';
import { CategoryBadge, PriorityBadge, StatusBadge, VerificationBadge } from '../components/Badges';
import { formatRelativeTime } from '../lib/geo';
import { getSavedSubmissions } from '../lib/trackingStore';
import type { PortalRepository } from '../lib/repository/types';
import type { IncidentStatus, SavedSubmissionRef, TrackedReport } from '../types/portal';

interface TrackPageProps {
  repo: PortalRepository;
  initialCode?: string;
}

const STEPS: Array<{ status: IncidentStatus; label: string }> = [
  { status: 'reported', label: 'Reported' },
  { status: 'dispatched', label: 'Dispatched' },
  { status: 'resolved', label: 'Resolved' },
];

export function TrackPage({ repo, initialCode = '' }: TrackPageProps) {
  const [code, setCode] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TrackedReport | null | undefined>(undefined);
  const [recent, setRecent] = useState<SavedSubmissionRef[]>([]);

  useEffect(() => {
    setRecent(getSavedSubmissions());
  }, []);

  const lookup = useCallback(
    async (value: string) => {
      const cleaned = value.trim();
      if (cleaned.length < 6) {
        setError('Enter your tracking code (at least 6 characters, e.g. DR-DEMO01).');
        return;
      }
      setError(null);
      setLoading(true);
      try {
        const found = await repo.trackReport(cleaned);
        setResult(found);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not fetch report status.');
      } finally {
        setLoading(false);
      }
    },
    [repo],
  );

  useEffect(() => {
    if (initialCode) {
      setCode(initialCode);
      void lookup(initialCode);
    }
  }, [initialCode, lookup]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void lookup(code);
  };

  const activeStepIdx = result ? STEPS.findIndex((s) => s.status === result.status) : -1;

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 pb-24 md:pb-10">
      <h1 id="main-heading" tabIndex={-1} className="text-2xl font-bold text-slate-900">
        Track Your Report
      </h1>
      <p className="mt-1 text-sm text-slate-600">
        Enter the tracking code shown when you submitted your emergency report — no account needed.
      </p>

      <search aria-label="Look up report by tracking code" className="mt-5">
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <label htmlFor="tracking-code-input" className="block text-sm font-bold text-slate-900">
            Tracking Code
          </label>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input
              id="tracking-code-input"
              name="code"
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              enterKeyHint="search"
              placeholder="e.g. DR-DEMO01"
              className="min-h-[48px] flex-1 rounded-lg border border-slate-400 bg-white px-3.5 font-mono text-base uppercase tracking-wider text-slate-900 placeholder:normal-case placeholder:font-sans placeholder:tracking-normal"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>{loading ? 'Checking…' : 'Check Status'}</span>
            </button>
          </div>

          {error && (
            <p role="alert" className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-red-700">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="font-semibold">Demo codes:</span>
            {['DR-DEMO01', 'DR-DEMO02', 'DR-DEMO03'].map((demo) => (
              <button
                key={demo}
                type="button"
                onClick={() => {
                  setCode(demo);
                  void lookup(demo);
                }}
                className="rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 font-mono font-semibold text-slate-800 hover:bg-slate-100"
              >
                {demo}
              </button>
            ))}
          </div>
        </form>
      </search>

      {result === null && (
        <div
          role="status"
          className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
        >
          No report matched that tracking code. Double-check the code, or call <strong>112</strong> if
          you need immediate help.
        </div>
      )}

      {result && (
        <section
          aria-label="Tracked report status"
          className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Report {result.trackingShortCode}
              </p>
              <h2 className="text-lg font-bold text-slate-900">{result.areaLabel}</h2>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <PriorityBadge priority={result.priority} />
              <StatusBadge status={result.status} />
            </div>
          </div>

          {/* Progress Stepper */}
          <nav aria-label="Rescue progress" className="mt-5">
            <ol className="grid grid-cols-3 gap-2 list-none p-0 m-0">
              {STEPS.map((step, idx) => {
                const done = idx < activeStepIdx;
                const current = idx === activeStepIdx;
                const Icon = done ? CheckCircle2 : current ? Clock : AlertTriangle;
                return (
                  <li
                    key={step.status}
                    aria-current={current ? 'step' : undefined}
                    className={`rounded-lg border p-3 text-center text-xs font-bold ${
                      current
                        ? 'border-blue-700 bg-blue-50 text-blue-900'
                        : done
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                          : 'border-slate-200 bg-slate-50 text-slate-500'
                    }`}
                  >
                    <Icon className="mx-auto mb-1 h-4 w-4" aria-hidden="true" />
                    <span>{step.label}</span>
                  </li>
                );
              })}
            </ol>
          </nav>

          <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm leading-relaxed text-slate-800 border border-slate-200">
            {result.summaryRedacted}
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <VerificationBadge
              isVerified={result.isVerified}
              needsHumanReview={result.needsHumanReview}
              safetyOverride={result.safetyOverride}
            />
            {result.categories.map((cat) => (
              <CategoryBadge key={cat} category={cat} />
            ))}
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-xs text-slate-600 tabular-nums sm:grid-cols-3">
            <div>
              <dt className="font-semibold text-slate-500">Submitted</dt>
              <dd className="mt-0.5 font-medium text-slate-900">
                {formatRelativeTime(result.submittedAt)}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-500">Last Updated</dt>
              <dd className="mt-0.5 font-medium text-slate-900">
                {formatRelativeTime(result.updatedAt)}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-500">Linked Reports</dt>
              <dd className="mt-0.5 inline-flex items-center gap-1 font-medium text-slate-900">
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{result.reportCount}</span>
              </dd>
            </div>
          </dl>

          <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-500">
            <Shield className="h-3.5 w-3.5 shrink-0 text-blue-700" aria-hidden="true" />
            <span>
              For your privacy, exact coordinates and contact numbers are never displayed on the tracking page.
            </span>
          </p>
        </section>
      )}

      {recent.length > 0 && (
        <section className="mt-6" aria-label="Reports submitted from this device">
          <h2 className="text-sm font-bold text-slate-900">Your Recent Reports (this device)</h2>
          <ul className="mt-2 space-y-2 list-none p-0 m-0" role="list">
            {recent.map((item) => (
              <li key={item.trackingShortCode}>
                <button
                  type="button"
                  onClick={() => {
                    setCode(item.trackingShortCode);
                    void lookup(item.trackingShortCode);
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <span className="font-mono text-sm font-bold text-slate-900">
                      {item.trackingShortCode}
                    </span>
                    <span className="ml-2 text-xs font-medium text-slate-600">{item.areaLabel}</span>
                    <p className="truncate text-xs text-slate-500">{item.summarySnippet}</p>
                  </div>
                  <span className="shrink-0 text-[11px] text-slate-500 tabular-nums">
                    {formatRelativeTime(item.submittedAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
