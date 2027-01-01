import { useCallback, useEffect, useMemo, useState } from 'react';
import { Map as MapIcon, PlusCircle, SearchCheck, ShieldAlert, Lock } from 'lucide-react';
import { EmergencyBanner } from './components/EmergencyBanner';
import { getPortalRepository } from './lib/repository';
import { AdminPage } from './pages/AdminPage';
import { MapPage } from './pages/MapPage';
import { ReportPage } from './pages/ReportPage';
import { TrackPage } from './pages/TrackPage';
import type { PublicIncident } from './types/portal';

type Route = 'map' | 'report' | 'track' | 'admin';

const BASE_PREFIX = import.meta.env.BASE_URL.replace(/\/+$/, '');

function stripBase(pathname: string): string {
  if (BASE_PREFIX && pathname.startsWith(BASE_PREFIX)) {
    const rest = pathname.slice(BASE_PREFIX.length);
    return rest.startsWith('/') ? rest : `/${rest}`;
  }
  return pathname;
}

function withBase(subpath: string): string {
  const normalized = subpath.startsWith('/') ? subpath : `/${subpath}`;
  return `${BASE_PREFIX}${normalized}` || '/';
}

function parseRoute(): { route: Route; code: string } {
  const path = stripBase(window.location.pathname);
  const params = new URLSearchParams(window.location.search);
  if (path.startsWith('/report')) return { route: 'report', code: '' };
  if (path.startsWith('/track')) return { route: 'track', code: params.get('code') ?? '' };
  if (path.startsWith('/admin')) return { route: 'admin', code: '' };
  return { route: 'map', code: '' };
}

export default function App() {
  const repo = useMemo(() => getPortalRepository(), []);
  const [{ route, code }, setNav] = useState(parseRoute);
  const [incidents, setIncidents] = useState<PublicIncident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const navigate = useCallback((nextRoute: Route, nextCode = '') => {
    const subPath =
      nextRoute === 'map'
        ? '/'
        : nextRoute === 'report'
          ? '/report'
          : nextRoute === 'admin'
            ? '/admin'
            : nextCode
              ? `/track?code=${encodeURIComponent(nextCode)}`
              : '/track';
    const path = withBase(subPath);
    if (window.location.pathname + window.location.search !== path) {
      window.history.pushState({}, '', path);
    }
    setNav({ route: nextRoute, code: nextCode });
    window.setTimeout(() => {
      document.getElementById('main-heading')?.focus({ preventScroll: true });
    }, 0);
  }, []);

  useEffect(() => {
    const onPop = () => setNav(parseRoute());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const titles: Record<Route, string> = {
      map: 'Live Command Map | Disaster Relief Portal',
      report: 'Report an Emergency | Disaster Relief Portal',
      track: 'Track Report | Disaster Relief Portal',
      admin: 'Responder Console | Disaster Relief Portal',
    };
    document.title = titles[route];
  }, [route]);

  const loadIncidents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await repo.listPublicIncidents();
      setIncidents(data);
      setLastUpdated(new Date());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load incident data.');
    } finally {
      setLoading(false);
    }
  }, [repo]);

  useEffect(() => {
    void loadIncidents();
    const unsubscribe = repo.subscribeToIncidents(() => {
      void loadIncidents();
    });
    return unsubscribe;
  }, [repo, loadIncidents]);

  const navItems: Array<{ id: Route; label: string; icon: typeof MapIcon }> = [
    { id: 'map', label: 'Live Map', icon: MapIcon },
    { id: 'report', label: 'Report', icon: PlusCircle },
    { id: 'track', label: 'Track', icon: SearchCheck },
    { id: 'admin', label: 'Admin', icon: Lock },
  ];

  return (
    <div
      className={`flex flex-col bg-slate-50 text-slate-900 ${
        route === 'map' ? 'min-h-dvh md:h-dvh md:overflow-hidden' : 'min-h-dvh'
      }`}
    >
      <a href="#main-heading" className="skip-link visually-hidden">
        Skip to main content
      </a>

      <EmergencyBanner isDemoMode={repo.mode === 'demo'} />

      <header className="sticky top-0 z-[500] border-b border-slate-800 bg-slate-900 text-white">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-2.5">
          <button
            type="button"
            onClick={() => navigate('map')}
            className="flex items-center gap-2.5 text-left"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-600 text-white shadow-sm">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <span className="block text-sm font-bold leading-tight sm:text-base">
                Disaster Relief Portal
              </span>
              <span className="block text-[11px] text-slate-300 leading-tight">
                Chennai Flood &amp; Cyclone Response
              </span>
            </div>
          </button>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-3.5 text-sm font-semibold transition-colors ${
                    active
                      ? item.id === 'report'
                        ? 'bg-red-600 text-white'
                        : 'bg-slate-700 text-white'
                      : 'text-slate-200 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="flex flex-1 flex-col min-h-0">
        {route === 'map' && (
          <MapPage
            incidents={incidents}
            loading={loading}
            error={error}
            lastUpdated={lastUpdated}
            onRefresh={() => void loadIncidents()}
            onNavigateReport={() => navigate('report')}
          />
        )}
        {route === 'report' && (
          <ReportPage
            repo={repo}
            onTrackCode={(trackingCode) => navigate('track', trackingCode)}
            onBackToMap={() => navigate('map')}
          />
        )}
        {route === 'track' && <TrackPage repo={repo} initialCode={code} />}
        {route === 'admin' && (
          <AdminPage repo={repo} onPublicDataChanged={() => void loadIncidents()} />
        )}
      </main>

      {/* Mobile bottom tab navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 inset-x-0 z-[500] grid grid-cols-4 border-t border-slate-300 bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = route === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${
                active
                  ? item.id === 'report'
                    ? 'text-red-700 bg-red-50'
                    : 'text-blue-800 bg-blue-50'
                  : 'text-slate-600'
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
