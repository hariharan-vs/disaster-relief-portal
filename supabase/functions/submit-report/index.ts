// Supabase Edge Function: submit-report
// Validates input, enforces IP rate limiting (429), guarantees idempotency via
// client_submission_id, splits public vs private coordinates, stores optional
// compressed photo in the private bucket, returns a tracking token, and fires
// a non-blocking async call to the FastAPI AI service (Phase 2).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-drill-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const VALID_CATEGORIES = new Set(['rescue', 'medical', 'food_water', 'infrastructure']);
const VALID_LANGS = new Set(['en', 'ta', 'tanglish', 'mixed']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const CHENNAI_AREAS: Array<{ name: string; lat: number; lng: number }> = [
  { name: 'Adyar', lat: 13.0012, lng: 80.2565 },
  { name: 'Velachery', lat: 12.9788, lng: 80.2209 },
  { name: 'T. Nagar', lat: 13.0418, lng: 80.2341 },
  { name: 'Tambaram', lat: 12.9249, lng: 80.1000 },
  { name: 'Mylapore', lat: 13.0339, lng: 80.2619 },
  { name: 'Sholinganallur', lat: 12.9010, lng: 80.2279 },
  { name: 'Guindy', lat: 13.0067, lng: 80.2206 },
  { name: 'Perambur', lat: 13.1186, lng: 80.2330 },
  { name: 'Saidapet', lat: 13.0213, lng: 80.2231 },
  { name: 'Besant Nagar', lat: 13.0002, lng: 80.2668 },
  { name: 'Anna Nagar', lat: 13.0850, lng: 80.2101 },
  { name: 'Egmore', lat: 13.0732, lng: 80.2609 },
  { name: 'Porur', lat: 13.0382, lng: 80.1565 },
  { name: 'Madipakkam', lat: 12.9647, lng: 80.1961 },
];

function json(body: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', ...extraHeaders },
  });
}

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function generateShortCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return `DR-${Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')}`;
}

function inferAreaLabel(lat: number, lng: number): string {
  let closest = 'Greater Chennai';
  let minDistSq = Infinity;
  for (const area of CHENNAI_AREAS) {
    const dLat = lat - area.lat;
    const dLng = lng - area.lng;
    const distSq = dLat * dLat + dLng * dLng;
    if (distSq < minDistSq) {
      minDistSq = distSq;
      closest = area.name;
    }
  }
  // Within ~6 km of a known Chennai neighborhood
  return minDistSq < 0.0036 ? closest : `Area ${lat.toFixed(2)}, ${lng.toFixed(2)}`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey =
    Deno.env.get('SUPABASE_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const rateLimitSalt = Deno.env.get('RATE_LIMIT_SALT') ?? 'change-me-salt';
  const drillMode = Deno.env.get('DRILL_MODE') === 'true';
  const drillSecret = Deno.env.get('DRILL_SECRET') ?? '';
  const aiServiceUrl = Deno.env.get('AI_SERVICE_URL') ?? '';
  const aiServiceSecret = Deno.env.get('AI_SERVICE_SECRET') ?? '';

  if (!supabaseUrl || !serviceRoleKey) {
    return json({ error: 'Server configuration missing.' }, 500);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  // Check optional drill bypass (ONLY active when DRILL_MODE=true and secret matches)
  const suppliedDrillSecret = req.headers.get('x-drill-secret') ?? '';
  const isDrillBypass =
    drillMode && drillSecret.length >= 16 && constantTimeEqual(suppliedDrillSecret, drillSecret);

  const clientIp =
    req.headers.get('cf-connecting-ip') ??
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown';
  const ipHash = await sha256Hex(`${rateLimitSalt}:${clientIp}`);

  if (!isDrillBypass) {
    const { data: rlData, error: rlError } = await supabase.rpc('check_and_increment_rate_limit', {
      p_ip_hash: ipHash,
      p_minute_limit: 5,
      p_hour_limit: 30,
    });
    if (rlError) {
      console.error('Rate limit check error:', rlError);
    } else if (rlData && rlData.allowed === false) {
      const retryAfter = Number(rlData.retry_after_seconds ?? 60);
      return json(
        {
          error: `Too many reports sent recently. Please wait ${retryAfter}s. If this is life-threatening, call 112 immediately.`,
          retryAfterSeconds: retryAfter,
        },
        429,
        { 'Retry-After': String(retryAfter) },
      );
    }
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid JSON request body.' }, 400);
  }

  const clientSubmissionId = String(body.clientSubmissionId ?? '');
  const description = String(body.description ?? '').trim();
  const languageHint = String(body.languageHint ?? 'en');
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const rawCategories = Array.isArray(body.categories) ? body.categories : [];
  const categories = rawCategories
    .map((c) => String(c))
    .filter((c) => VALID_CATEGORIES.has(c));

  if (!UUID_RE.test(clientSubmissionId)) {
    return json({ error: 'Invalid clientSubmissionId (UUID v4 required).' }, 400);
  }
  if (description.length < 5 || description.length > 2000) {
    return json({ error: 'Description must be between 5 and 2000 characters.' }, 400);
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return json({ error: 'Valid latitude and longitude coordinates are required.' }, 400);
  }
  if (!VALID_LANGS.has(languageHint)) {
    return json({ error: 'Invalid languageHint.' }, 400);
  }
  if (phone && !/^\+?[\d\s\-()]{7,20}$/.test(phone)) {
    return json({ error: 'Optional phone number format is invalid.' }, 400);
  }

  // Optional compressed base64 photo upload into private bucket
  let photoPath: string | null = null;
  if (typeof body.photoBase64 === 'string' && body.photoBase64.startsWith('data:image/')) {
    const match = body.photoBase64.match(/^data:(image\/(jpeg|webp|png));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      return json({ error: 'Photo must be JPEG, WebP, or PNG base64 data.' }, 400);
    }
    const mimeType = match[1];
    const ext = match[2] === 'jpeg' ? 'jpg' : match[2];
    const binary = Uint8Array.from(atob(match[3]), (c) => c.charCodeAt(0));
    if (binary.byteLength > 1_500_000) {
      return json({ error: 'Compressed photo exceeds 1.5 MB limit.' }, 400);
    }
    const candidatePath = `reports/${clientSubmissionId}.${ext}`;
    const { error: uploadErr } = await supabase.storage
      .from('incident-photos')
      .upload(candidatePath, binary, { contentType: mimeType, upsert: true });
    if (!uploadErr) {
      photoPath = candidatePath;
    } else {
      console.error('Photo upload failed (report still saved):', uploadErr);
    }
  }

  const rawTokenBytes = new Uint8Array(16);
  crypto.getRandomValues(rawTokenBytes);
  const trackingToken = Array.from(rawTokenBytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const trackingTokenHash = await sha256Hex(trackingToken);
  const trackingShortCode = generateShortCode();
  const areaLabel = inferAreaLabel(lat, lng);

  const { data: result, error: rpcError } = await supabase.rpc('submit_report_atomic', {
    p_client_submission_id: clientSubmissionId,
    p_tracking_token_hash: trackingTokenHash,
    p_tracking_short_code: trackingShortCode,
    p_description: description,
    p_language_hint: languageHint,
    p_categories: categories,
    p_exact_lat: lat,
    p_exact_lng: lng,
    p_area_label: areaLabel,
    p_phone: phone || null,
    p_photo_path: photoPath,
    p_submitted_ip_hash: ipHash,
  });

  if (rpcError) {
    console.error('submit_report_atomic error:', rpcError);
    return json({ error: 'Could not save report. Please retry or call 112.' }, 500);
  }

  // Non-blocking AI triage hook (Phase 2). Failure NEVER rejects or blocks the report.
  if (aiServiceUrl && !result?.deduplicated) {
    fetch(`${aiServiceUrl.replace(/\/$/, '')}/triage`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(aiServiceSecret ? { 'X-AI-Service-Secret': aiServiceSecret } : {}),
      },
      body: JSON.stringify({
        report_id: result.reportId,
        incident_id: result.incidentId,
        description,
        language_hint: languageHint,
        lat,
        lng,
      }),
      signal: AbortSignal.timeout(8000),
    }).catch((err) => {
      console.warn('AI triage hook unreachable (report stays flagged for review):', err?.message ?? err);
    });
  }

  return json({
    ...result,
    // Token is returned once on initial creation; short code remains trackable too.
    trackingToken: result?.deduplicated ? undefined : trackingToken,
  });
});
