-- =============================================================================
-- 0001_schema_and_pgvector.sql
-- Core schema for Disaster Relief & Emergency Mapping Portal.
-- Enforces privacy separation (public fuzzed vs private exact), immutability
-- of raw reports, idempotent submissions, and configurable triage thresholds.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

-- -----------------------------------------------------------------------------
-- Utility helpers for privacy (deterministic ~400 m coordinate grid + redaction)
-- At Chennai's latitude (~13.08 N), 0.0036 deg ≈ 400 m lat / 390 m lng.
-- Deterministic snapping prevents pin jitter across refreshes while hiding
-- exact house-level coordinates from public/unauthenticated viewers.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fuzz_coord(val double precision)
RETURNS double precision
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = ''
AS $$
  SELECT ROUND((val / 0.0036)::numeric)::double precision * 0.0036;
$$;

-- Mask phone-like digit sequences (7 to 13 digits with optional spaces/hyphens/+91)
CREATE OR REPLACE FUNCTION public.redact_phone_numbers(input_text text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT regexp_replace(
    COALESCE(input_text, ''),
    '(\+?91[\s\-]?)?[6-9]\d{4}[\s\-]?\d{5}|(\+?\d[\d\s\-]{7,13}\d)',
    '[phone hidden]',
    'g'
  );
$$;

-- Validate allowed category labels
CREATE OR REPLACE FUNCTION public.categories_are_valid(cats text[])
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT COALESCE(array_length(cats, 1), 0) >= 0
     AND cats <@ ARRAY['rescue', 'medical', 'food_water', 'infrastructure']::text[];
$$;

-- -----------------------------------------------------------------------------
-- Roles (never writable by end users)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role       text NOT NULL CHECK (role IN ('volunteer', 'coordinator')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- Configurable AI & deduplication thresholds (singleton row)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.triage_config (
  id                       integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  max_distance_meters      integer NOT NULL DEFAULT 500 CHECK (max_distance_meters BETWEEN 50 AND 10000),
  max_time_minutes         integer NOT NULL DEFAULT 180 CHECK (max_time_minutes BETWEEN 15 AND 10080),
  min_cosine_similarity    double precision NOT NULL DEFAULT 0.72 CHECK (min_cosine_similarity BETWEEN 0.1 AND 0.99),
  ai_review_threshold      double precision NOT NULL DEFAULT 0.60 CHECK (ai_review_threshold BETWEEN 0.1 AND 0.99),
  category_score_threshold double precision NOT NULL DEFAULT 0.45 CHECK (category_score_threshold BETWEEN 0.1 AND 0.99),
  updated_by               uuid REFERENCES auth.users(id),
  updated_at               timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.triage_config (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- Incidents (aggregated public-safe records; exact coords live in incidents_private)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.incidents (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status                   text NOT NULL DEFAULT 'reported'
                             CHECK (status IN ('reported', 'dispatched', 'resolved')),
  priority                 text NOT NULL DEFAULT 'moderate'
                             CHECK (priority IN ('critical', 'high', 'moderate')),
  categories               text[] NOT NULL DEFAULT ARRAY[]::text[]
                             CHECK (public.categories_are_valid(categories)),
  is_verified              boolean NOT NULL DEFAULT false,
  needs_human_review       boolean NOT NULL DEFAULT true,
  safety_override          boolean NOT NULL DEFAULT false,
  triage_status            text NOT NULL DEFAULT 'pending'
                             CHECK (triage_status IN ('pending', 'completed', 'needs_review', 'ai_failed')),
  ai_confidence            double precision CHECK (ai_confidence IS NULL OR (ai_confidence >= 0 AND ai_confidence <= 1)),
  report_count             integer NOT NULL DEFAULT 1 CHECK (report_count >= 1),
  approx_lat               double precision NOT NULL CHECK (approx_lat BETWEEN -90 AND 90),
  approx_lng               double precision NOT NULL CHECK (approx_lng BETWEEN -180 AND 180),
  area_label               text NOT NULL DEFAULT 'Chennai Area',
  primary_summary_redacted text NOT NULL,
  is_archived              boolean NOT NULL DEFAULT false,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.incidents_private (
  incident_id uuid PRIMARY KEY REFERENCES public.incidents(id) ON DELETE RESTRICT,
  exact_lat   double precision NOT NULL CHECK (exact_lat BETWEEN -90 AND 90),
  exact_lng   double precision NOT NULL CHECK (exact_lng BETWEEN -180 AND 180),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- Reports (every original submission is preserved permanently; never auto-deleted)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reports (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_submission_id uuid NOT NULL UNIQUE,
  tracking_token_hash  text NOT NULL UNIQUE,
  tracking_short_code  text NOT NULL UNIQUE,
  incident_id          uuid NOT NULL REFERENCES public.incidents(id) ON DELETE RESTRICT,
  description          text NOT NULL CHECK (char_length(description) BETWEEN 5 AND 2000),
  language_hint        text NOT NULL DEFAULT 'en' CHECK (language_hint IN ('en', 'ta', 'tanglish', 'mixed')),
  categories           text[] NOT NULL DEFAULT ARRAY[]::text[]
                         CHECK (public.categories_are_valid(categories)),
  ai_categories        text[] NOT NULL DEFAULT ARRAY[]::text[]
                         CHECK (public.categories_are_valid(ai_categories)),
  priority             text NOT NULL DEFAULT 'moderate'
                         CHECK (priority IN ('critical', 'high', 'moderate')),
  ai_priority          text CHECK (ai_priority IS NULL OR ai_priority IN ('critical', 'high', 'moderate')),
  ai_confidence        double precision CHECK (ai_confidence IS NULL OR (ai_confidence >= 0 AND ai_confidence <= 1)),
  triage_status        text NOT NULL DEFAULT 'pending'
                         CHECK (triage_status IN ('pending', 'completed', 'needs_review', 'ai_failed')),
  safety_override      boolean NOT NULL DEFAULT false,
  safety_matched_terms text[] NOT NULL DEFAULT ARRAY[]::text[],
  embedding            extensions.vector(384),
  is_verified          boolean NOT NULL DEFAULT false,
  needs_human_review   boolean NOT NULL DEFAULT true,
  manual_link_lock     boolean NOT NULL DEFAULT false,
  is_archived          boolean NOT NULL DEFAULT false,
  area_label           text NOT NULL DEFAULT 'Chennai Area',
  approx_lat           double precision NOT NULL,
  approx_lng           double precision NOT NULL,
  created_at           timestamptz NOT NULL DEFAULT now()
);

-- Private PII & media metadata (visible ONLY to volunteers & coordinators)
CREATE TABLE IF NOT EXISTS public.reports_private (
  report_id         uuid PRIMARY KEY REFERENCES public.reports(id) ON DELETE RESTRICT,
  exact_lat         double precision NOT NULL CHECK (exact_lat BETWEEN -90 AND 90),
  exact_lng         double precision NOT NULL CHECK (exact_lng BETWEEN -180 AND 180),
  phone             text CHECK (phone IS NULL OR char_length(phone) <= 24),
  photo_path        text CHECK (photo_path IS NULL OR char_length(photo_path) <= 500),
  submitted_ip_hash text,
  created_at        timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- Auditable duplicate links (Phase 2 AI + Phase 3 Coordinator merge/split)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.duplicate_links (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_a_id       uuid NOT NULL REFERENCES public.reports(id) ON DELETE RESTRICT,
  report_b_id       uuid NOT NULL REFERENCES public.reports(id) ON DELETE RESTRICT,
  incident_id       uuid NOT NULL REFERENCES public.incidents(id) ON DELETE RESTRICT,
  distance_m        double precision CHECK (distance_m IS NULL OR distance_m >= 0),
  time_diff_min     double precision CHECK (time_diff_min IS NULL OR time_diff_min >= 0),
  cosine_similarity double precision CHECK (cosine_similarity IS NULL OR (cosine_similarity >= -1 AND cosine_similarity <= 1)),
  match_source      text NOT NULL CHECK (match_source IN ('ai', 'coordinator')),
  created_by        uuid REFERENCES auth.users(id),
  created_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (report_a_id <> report_b_id)
);

-- -----------------------------------------------------------------------------
-- Append-only audit log
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id    uuid REFERENCES auth.users(id),
  actor_role  text,
  action      text NOT NULL,
  entity_type text NOT NULL CHECK (entity_type IN ('incident', 'report', 'triage_config', 'duplicate_link')),
  entity_id   text NOT NULL,
  metadata    jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- Rate-limit buckets (server/service_role access only)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.submission_rate_limits (
  ip_hash       text NOT NULL,
  window_kind   text NOT NULL CHECK (window_kind IN ('minute', 'hour')),
  window_start  timestamptz NOT NULL,
  request_count integer NOT NULL DEFAULT 1 CHECK (request_count >= 1),
  PRIMARY KEY (ip_hash, window_kind, window_start)
);

-- -----------------------------------------------------------------------------
-- Updated-at trigger
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_incidents_updated_at ON public.incidents;
CREATE TRIGGER trg_incidents_updated_at
  BEFORE UPDATE ON public.incidents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Indexes
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_incidents_active_priority
  ON public.incidents (is_archived, status, priority, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_incidents_coords
  ON public.incidents (approx_lat, approx_lng)
  WHERE is_archived = false;

CREATE INDEX IF NOT EXISTS idx_reports_incident_id
  ON public.reports (incident_id);

CREATE INDEX IF NOT EXISTS idx_reports_created_at
  ON public.reports (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_reports_embedding_hnsw
  ON public.reports USING hnsw (embedding extensions.vector_cosine_ops);

CREATE INDEX IF NOT EXISTS idx_duplicate_links_incident
  ON public.duplicate_links (incident_id);

CREATE INDEX IF NOT EXISTS idx_audit_log_entity
  ON public.audit_log (entity_type, entity_id, created_at DESC);
