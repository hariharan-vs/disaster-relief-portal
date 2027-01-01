import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Copy,
  Lock,
  Send,
  Trash2,
  AlertCircle,
  SearchCheck,
  Map as MapIcon,
} from 'lucide-react';
import { LocationPicker } from '../components/LocationPicker';
import { VoiceInput } from '../components/VoiceInput';
import { detectLanguageHint, redactPhoneNumbers } from '../lib/geo';
import { compressImageForUpload, formatBytes, type CompressedImageResult } from '../lib/imageCompress';
import { saveSubmissionRef } from '../lib/trackingStore';
import type { PortalRepository } from '../lib/repository/types';
import {
  CATEGORY_META,
  type Category,
  type SubmitReportResult,
} from '../types/portal';

interface ReportPageProps {
  repo: PortalRepository;
  onTrackCode: (code: string) => void;
  onBackToMap: () => void;
}

const ALL_CATEGORIES: Category[] = ['rescue', 'medical', 'food_water', 'infrastructure'];

export function ReportPage({ repo, onTrackCode, onBackToMap }: ReportPageProps) {
  const formRef = useRef<HTMLFormElement | null>(null);
  const announcerRef = useRef<HTMLDivElement | null>(null);
  const announceTimerRef = useRef<number | null>(null);

  const [clientSubmissionId, setClientSubmissionId] = useState<string>(() => crypto.randomUUID());
  const [description, setDescription] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [phone, setPhone] = useState('');
  const [photo, setPhoto] = useState<CompressedImageResult | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<SubmitReportResult | null>(null);
  const [copied, setCopied] = useState(false);

  // Sync :user-invalid with aria-invalid + aria-describedby error linking
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;

    const linkError = (el: HTMLElement, shown: boolean) => {
      const errorId = el.dataset.error;
      if (!errorId) return;
      const ids = (el.getAttribute('aria-describedby') || '')
        .split(/\s+/)
        .filter((id) => id && id !== errorId);
      if (shown) ids.push(errorId);
      if (ids.length > 0) el.setAttribute('aria-describedby', ids.join(' '));
      else el.removeAttribute('aria-describedby');
    };

    const syncAria = (target: EventTarget | null, announce = false) => {
      if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
      const invalid = target.matches(':user-invalid');
      if (invalid) {
        target.setAttribute('aria-invalid', 'true');
        linkError(target, true);
        if (announce && target.dataset.error) {
          const errEl = document.getElementById(target.dataset.error);
          if (errEl && announcerRef.current) {
            if (announceTimerRef.current) window.clearTimeout(announceTimerRef.current);
            announcerRef.current.textContent = '';
            announceTimerRef.current = window.setTimeout(() => {
              if (announcerRef.current) {
                announcerRef.current.textContent = errEl.textContent?.trim() ?? '';
              }
            }, 400);
          }
        }
      } else {
        target.setAttribute('aria-invalid', 'false');
        linkError(target, false);
      }
    };

    form.querySelectorAll('input, textarea').forEach((el) => {
      if (!el.hasAttribute('aria-invalid')) el.setAttribute('aria-invalid', 'false');
    });

    const onBlur = (e: FocusEvent) => syncAria(e.target, true);
    const onInput = (e: Event) => syncAria(e.target, false);
    const onInvalid = (e: Event) => syncAria(e.target, false);

    form.addEventListener('blur', onBlur, true);
    form.addEventListener('input', onInput);
    form.addEventListener('invalid', onInvalid, true);
    return () => {
      form.removeEventListener('blur', onBlur, true);
      form.removeEventListener('input', onInput);
      form.removeEventListener('invalid', onInvalid, true);
      if (announceTimerRef.current) window.clearTimeout(announceTimerRef.current);
    };
  }, [receipt]);

  const handleVoiceTranscript = (text: string) => {
    setDescription((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhotoError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressing(true);
    try {
      const compressed = await compressImageForUpload(file);
      setPhoto(compressed);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Could not process image.');
    } finally {
      setCompressing(false);
    }
  };

  const toggleCategory = (cat: Category) => {
    setCategories((prev) => (prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]));
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitError(null);
    setLocationError(null);

    if (lat === null || lng === null) {
      setLocationError('Please share your GPS location or tap the map to place a pin.');
      document.getElementById('location-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    setSubmitting(true);
    try {
      const result = await repo.submitReport({
        clientSubmissionId,
        description: description.trim(),
        languageHint: detectLanguageHint(description),
        categories,
        lat,
        lng,
        phone: phone.trim() || undefined,
        photoBase64: photo?.dataUrl ?? null,
      });

      saveSubmissionRef({
        trackingShortCode: result.trackingShortCode,
        trackingToken: result.trackingToken,
        areaLabel: result.areaLabel,
        submittedAt: result.createdAt,
        summarySnippet: redactPhoneNumbers(description.trim()).slice(0, 90),
      });

      setReceipt(result);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Could not send report. Please retry or call 112 immediately.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setClientSubmissionId(crypto.randomUUID());
    setDescription('');
    setCategories([]);
    setLat(null);
    setLng(null);
    setPhone('');
    setPhoto(null);
    setPhotoError(null);
    setLocationError(null);
    setSubmitError(null);
    setReceipt(null);
    setCopied(false);
  };

  const handleCopyCode = async () => {
    if (!receipt) return;
    try {
      await navigator.clipboard.writeText(receipt.trackingShortCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  if (receipt) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-6">
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-emerald-300 bg-white p-6 shadow-sm"
        >
          <div className="flex items-center gap-3 text-emerald-800">
            <CheckCircle2 className="h-9 w-9 shrink-0" aria-hidden="true" />
            <div>
              <h1 id="main-heading" tabIndex={-1} className="text-xl font-bold text-slate-900">
                {receipt.deduplicated ? 'Report Already Received' : 'Emergency Report Sent'}
              </h1>
              <p className="text-sm text-slate-600">
                Area: <strong>{receipt.areaLabel}</strong> · Added to live command map (pending review).
              </p>
            </div>
          </div>

          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Your Tracking Code (save this to check status)
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <code className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-mono text-2xl font-bold tracking-wider text-slate-900">
                {receipt.trackingShortCode}
              </code>
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                <span>{copied ? 'Copied!' : 'Copy Code'}</span>
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-600">
              No account needed. Only you can track your report details with this code. Public map pins
              are snapped to ~400 m and phone numbers are never shown publicly.
            </p>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onTrackCode(receipt.trackingShortCode)}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <SearchCheck className="h-4 w-4" aria-hidden="true" />
              <span>Track This Report</span>
            </button>
            <button
              type="button"
              onClick={onBackToMap}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              <MapIcon className="h-4 w-4" aria-hidden="true" />
              <span>View Live Map</span>
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex min-h-[48px] items-center px-4 text-sm font-semibold text-blue-700 hover:underline"
            >
              Submit Another Report
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 pb-24 md:pb-10">
      <div ref={announcerRef} aria-live="polite" className="visually-hidden" />

      <div className="mb-5">
        <h1 id="main-heading" tabIndex={-1} className="text-2xl font-bold text-slate-900">
          Report an Emergency
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          No account required. Write or speak in English, Tamil, or Tanglish. Your exact pin and phone
          number stay private to verified volunteers and coordinators.
        </p>
      </div>

      <form
        ref={formRef}
        onSubmit={handleSubmit}
        aria-labelledby="main-heading"
        className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
      >
        {/* 1. Voice Dictation */}
        <div>
          <span className="mb-2 block text-sm font-bold text-slate-900">
            1. Voice Input <span className="font-normal text-slate-500">(optional)</span>
          </span>
          <VoiceInput onTranscript={handleVoiceTranscript} />
        </div>

        {/* 2. Description */}
        <div>
          <label htmlFor="report-description" className="block text-sm font-bold text-slate-900">
            2. What is happening? <span className="text-red-700" aria-hidden="true">*</span>
          </label>
          <p id="desc-hint" className="mt-0.5 mb-2 text-xs text-slate-600">
            Include landmarks, water level, number of people, or urgent medical needs (min 5 characters).
            Avoid pasting someone else&apos;s private phone number here — use the private phone field below.
          </p>
          <textarea
            id="report-description"
            name="description"
            rows={4}
            required
            minLength={5}
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            aria-describedby="desc-hint"
            data-error="desc-error"
            placeholder="e.g. Water waist deep near Velachery bus stand, elderly person stuck on 1st floor..."
            className="w-full rounded-lg border border-slate-400 bg-white p-3 text-slate-900 placeholder:text-slate-400 min-h-[112px]"
          />
          <div id="desc-error" className="field-error mt-1.5 items-center gap-1.5 text-xs font-semibold text-red-700">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Error: Describe the emergency in at least 5 characters.</span>
          </div>
          <p className="mt-1 text-right text-[11px] text-slate-500 tabular-nums">
            {description.length} / 2000
          </p>
        </div>

        {/* 3. Optional Quick Categories */}
        <fieldset className="border-0 p-0 m-0">
          <legend className="text-sm font-bold text-slate-900">
            3. Type of help needed <span className="font-normal text-slate-500">(optional, select all that apply)</span>
          </legend>
          <p className="mt-0.5 mb-2 text-xs text-slate-600">
            In Phase 2, AI triage will also verify and classify categories automatically.
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ALL_CATEGORIES.map((cat) => (
              <label
                key={cat}
                className="flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-800 has-[:checked]:border-blue-800 has-[:checked]:bg-blue-700 has-[:checked]:text-white transition-colors"
              >
                <input
                  type="checkbox"
                  name="categories"
                  value={cat}
                  checked={categories.includes(cat)}
                  onChange={() => toggleCategory(cat)}
                  className="visually-hidden"
                />
                <span>{CATEGORY_META[cat].short}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {/* 4. Location */}
        <div id="location-section">
          <span className="mb-1 block text-sm font-bold text-slate-900">
            4. Location <span className="text-red-700" aria-hidden="true">*</span>
          </span>
          <LocationPicker
            lat={lat}
            lng={lng}
            onChange={(nextLat, nextLng) => {
              setLat(nextLat);
              setLng(nextLng);
              setLocationError(null);
            }}
          />
          {locationError && (
            <p role="alert" className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-red-700">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{locationError}</span>
            </p>
          )}
        </div>

        {/* 5. Compressed Photo */}
        <div>
          <label htmlFor="report-photo" className="block text-sm font-bold text-slate-900">
            5. Photo <span className="font-normal text-slate-500">(optional, auto-compressed)</span>
          </label>
          <p id="photo-hint" className="mt-0.5 mb-2 text-xs text-slate-600">
            Photos are shrunk in your browser to save mobile data and strip EXIF GPS tags automatically.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <label
              htmlFor="report-photo"
              className="inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-4 text-sm font-semibold text-slate-800 hover:bg-slate-100"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              <span>{compressing ? 'Compressing…' : photo ? 'Replace Photo' : 'Attach Photo'}</span>
            </label>
            <input
              id="report-photo"
              name="photo"
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoChange}
              aria-describedby="photo-hint"
              className="visually-hidden"
            />
            {photo && (
              <button
                type="button"
                onClick={() => setPhoto(null)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-800 hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Remove</span>
              </button>
            )}
          </div>
          {photoError && (
            <p role="alert" className="mt-2 text-xs font-semibold text-red-700">
              {photoError}
            </p>
          )}
          {photo && (
            <div className="mt-3 flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <img
                src={photo.dataUrl}
                alt="Compressed emergency photo preview"
                className="h-16 w-16 rounded object-cover border border-slate-300"
              />
              <div className="text-xs text-slate-700 tabular-nums">
                <p className="font-semibold text-slate-900">Ready to upload ({photo.width}×{photo.height})</p>
                <p>
                  {formatBytes(photo.originalBytes)} → <strong>{formatBytes(photo.compressedBytes)}</strong> · EXIF GPS stripped
                </p>
              </div>
            </div>
          )}
        </div>

        {/* 6. Optional Private Phone */}
        <div>
          <label htmlFor="report-phone" className="block text-sm font-bold text-slate-900">
            6. Callback Phone Number <span className="font-normal text-slate-500">(optional)</span>
          </label>
          <p id="phone-hint" className="mt-0.5 mb-2 flex items-center gap-1 text-xs text-slate-600">
            <Lock className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
            <span>Never shown publicly — visible only to authenticated volunteers and coordinators.</span>
          </p>
          <input
            id="report-phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            pattern="\+?[0-9\s\-\(\)]{7,20}"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            aria-describedby="phone-hint"
            data-error="phone-error"
            placeholder="e.g. +91 98400 12345"
            className="min-h-[48px] w-full rounded-lg border border-slate-400 bg-white px-3 text-slate-900 placeholder:text-slate-400"
          />
          <div id="phone-error" className="field-error mt-1.5 items-center gap-1.5 text-xs font-semibold text-red-700">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Error: Enter a valid phone number (7–20 digits) or leave this optional field blank.</span>
          </div>
        </div>

        {submitError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-sm font-medium text-red-900"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || compressing}
          className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-6 text-base font-bold text-white shadow-sm hover:bg-red-700 disabled:opacity-60 transition-colors"
        >
          <Send className="h-5 w-5" aria-hidden="true" />
          <span>{submitting ? 'Sending Report…' : 'Submit Emergency Report'}</span>
        </button>
      </form>
    </div>
  );
}
