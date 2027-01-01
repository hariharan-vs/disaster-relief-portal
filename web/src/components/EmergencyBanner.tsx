import { PhoneCall, AlertTriangle, Database } from 'lucide-react';

interface EmergencyBannerProps {
  isDemoMode: boolean;
}

export function EmergencyBanner({ isDemoMode }: EmergencyBannerProps) {
  return (
    <div className="w-full">
      <div
        role="region"
        aria-label="Emergency helpline notice"
        className="bg-red-700 text-white px-3 py-1.5 text-xs sm:px-4 sm:py-2 sm:text-sm"
      >
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 font-medium leading-snug">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true" />
            <span>
              <strong>Not a replacement for emergency services:</strong> Call{' '}
              <strong>112</strong> (National), <strong>1070</strong>, or <strong>1077</strong> for
              immediate help.
            </span>
          </p>
          <a
            href="tel:112"
            className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-md bg-white px-2.5 py-1 text-xs font-bold text-red-800 hover:bg-red-50 transition-colors"
          >
            <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Call 112</span>
          </a>
        </div>
      </div>
      {isDemoMode && (
        <div
          role="status"
          className="border-b border-amber-300 bg-amber-50 px-4 py-1.5 text-xs text-amber-950"
        >
          <div className="mx-auto flex max-w-[1440px] items-center gap-2">
            <Database className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
            <span>
              <strong>Local Demo Mode:</strong> Supabase keys are not set in{' '}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">web/.env</code>.
              Reports persist in this browser with cross-tab live sync. SQL migrations &amp; Edge Function
              are ready in <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">supabase/</code>.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
