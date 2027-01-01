-- =============================================================================
-- 0003_rpcs_tracking_and_coord.sql
-- Controlled RPCs for:
--   1. Atomic, idempotent report ingestion (service_role / Edge Function only)
--   2. Atomic IP rate limiting (service_role / Edge Function only)
--   3. Privacy-safe citizen tracking by secret token (anon + authenticated)
--   4. Role-checked incident status updates (volunteers + coordinators)
-- =============================================================================

-- 1. Citizen tracking RPC: returns ONLY the single report matching p_token
--    (never exposes phone numbers, exact coordinates, or other reports).
CREATE OR REPLACE FUNCTION public.track_report(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_hash text;
  v_result jsonb;
BEGIN
  IF p_token IS NULL OR char_length(trim(p_token)) < 6 THEN
    RETURN NULL;
  END IF;

  v_hash := encode(extensions.digest(trim(p_token), 'sha256'), 'hex');

  SELECT jsonb_build_object(
    'trackingShortCode', r.tracking_short_code,
    'incidentId',        i.id,
    'status',            i.status,
    'priority',          i.priority,
    'categories',        i.categories,
    'isVerified',        i.is_verified,
    'needsHumanReview',  i.needs_human_review,
    'triageStatus',      r.triage_status,
    'safetyOverride',    r.safety_override,
    'reportCount',       i.report_count,
    'areaLabel',         r.area_label,
    'summaryRedacted',   public.redact_phone_numbers(r.description),
    'submittedAt',       r.created_at,
    'updatedAt',         i.updated_at
  )
  INTO v_result
  FROM public.reports r
  JOIN public.incidents i ON i.id = r.incident_id
  WHERE r.tracking_token_hash = v_hash
     OR upper(r.tracking_short_code) = upper(trim(p_token))
  LIMIT 1;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.track_report(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.track_report(text) TO anon, authenticated;

-- 2. Atomic rate-limit increment (service_role only)
CREATE OR REPLACE FUNCTION public.check_and_increment_rate_limit(
  p_ip_hash      text,
  p_minute_limit integer DEFAULT 5,
  p_hour_limit   integer DEFAULT 30
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_min_bucket  timestamptz := date_trunc('minute', now());
  v_hour_bucket timestamptz := date_trunc('hour', now());
  v_min_count   integer;
  v_hour_count  integer;
BEGIN
  -- Prune expired buckets opportunistically
  DELETE FROM public.submission_rate_limits
  WHERE window_start < now() - interval '2 hours';

  INSERT INTO public.submission_rate_limits (ip_hash, window_kind, window_start, request_count)
  VALUES (p_ip_hash, 'minute', v_min_bucket, 1)
  ON CONFLICT (ip_hash, window_kind, window_start)
  DO UPDATE SET request_count = public.submission_rate_limits.request_count + 1
  RETURNING request_count INTO v_min_count;

  INSERT INTO public.submission_rate_limits (ip_hash, window_kind, window_start, request_count)
  VALUES (p_ip_hash, 'hour', v_hour_bucket, 1)
  ON CONFLICT (ip_hash, window_kind, window_start)
  DO UPDATE SET request_count = public.submission_rate_limits.request_count + 1
  RETURNING request_count INTO v_hour_count;

  IF v_min_count > p_minute_limit THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'retry_after_seconds', GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_min_bucket + interval '1 minute' - now())))::int),
      'reason', 'minute_limit'
    );
  END IF;

  IF v_hour_count > p_hour_limit THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'retry_after_seconds', GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_hour_bucket + interval '1 hour' - now())))::int),
      'reason', 'hour_limit'
    );
  END IF;

  RETURN jsonb_build_object('allowed', true, 'retry_after_seconds', 0);
END;
$$;

REVOKE ALL ON FUNCTION public.check_and_increment_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_and_increment_rate_limit(text, integer, integer) TO service_role;

-- 3. Atomic, idempotent report ingestion (service_role only)
CREATE OR REPLACE FUNCTION public.submit_report_atomic(
  p_client_submission_id uuid,
  p_tracking_token_hash  text,
  p_tracking_short_code  text,
  p_description          text,
  p_language_hint        text,
  p_categories           text[],
  p_exact_lat            double precision,
  p_exact_lng            double precision,
  p_area_label           text,
  p_phone                text,
  p_photo_path           text,
  p_submitted_ip_hash    text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing      record;
  v_approx_lat    double precision := public.fuzz_coord(p_exact_lat);
  v_approx_lng    double precision := public.fuzz_coord(p_exact_lng);
  v_summary       text := left(public.redact_phone_numbers(trim(p_description)), 220);
  v_incident_id   uuid;
  v_report_id     uuid;
  v_safe_cats     text[] := COALESCE(NULLIF(p_categories, ARRAY[]::text[]), ARRAY[]::text[]);
BEGIN
  -- Idempotency check: reconnect retries never create duplicate rows
  SELECT r.id, r.incident_id, r.tracking_short_code, i.status, i.priority, i.categories, r.area_label, r.created_at
    INTO v_existing
  FROM public.reports r
  JOIN public.incidents i ON i.id = r.incident_id
  WHERE r.client_submission_id = p_client_submission_id
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'deduplicated', true,
      'reportId', v_existing.id,
      'incidentId', v_existing.incident_id,
      'trackingShortCode', v_existing.tracking_short_code,
      'status', v_existing.status,
      'priority', v_existing.priority,
      'categories', v_existing.categories,
      'areaLabel', v_existing.area_label,
      'createdAt', v_existing.created_at
    );
  END IF;

  INSERT INTO public.incidents (
    status, priority, categories, is_verified, needs_human_review,
    triage_status, report_count, approx_lat, approx_lng, area_label, primary_summary_redacted
  )
  VALUES (
    'reported', 'moderate', v_safe_cats, false, true,
    'pending', 1, v_approx_lat, v_approx_lng, p_area_label, v_summary
  )
  RETURNING id INTO v_incident_id;

  INSERT INTO public.incidents_private (incident_id, exact_lat, exact_lng)
  VALUES (v_incident_id, p_exact_lat, p_exact_lng);

  INSERT INTO public.reports (
    client_submission_id, tracking_token_hash, tracking_short_code,
    incident_id, description, language_hint, categories,
    priority, triage_status, needs_human_review, area_label, approx_lat, approx_lng
  )
  VALUES (
    p_client_submission_id, p_tracking_token_hash, p_tracking_short_code,
    v_incident_id, trim(p_description), p_language_hint, v_safe_cats,
    'moderate', 'pending', true, p_area_label, v_approx_lat, v_approx_lng
  )
  RETURNING id INTO v_report_id;

  INSERT INTO public.reports_private (
    report_id, exact_lat, exact_lng, phone, photo_path, submitted_ip_hash
  )
  VALUES (
    v_report_id, p_exact_lat, p_exact_lng, NULLIF(trim(p_phone), ''), NULLIF(trim(p_photo_path), ''), p_submitted_ip_hash
  );

  RETURN jsonb_build_object(
    'deduplicated', false,
    'reportId', v_report_id,
    'incidentId', v_incident_id,
    'trackingShortCode', p_tracking_short_code,
    'status', 'reported',
    'priority', 'moderate',
    'categories', v_safe_cats,
    'areaLabel', p_area_label,
    'approxLat', v_approx_lat,
    'approxLng', v_approx_lng,
    'createdAt', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_report_atomic(
  uuid, text, text, text, text, text[], double precision, double precision, text, text, text, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_report_atomic(
  uuid, text, text, text, text, text[], double precision, double precision, text, text, text, text
) TO service_role;

-- 4. Volunteer/Coordinator status update RPC (full UI in Phase 3)
CREATE OR REPLACE FUNCTION public.update_incident_status(
  p_incident_id uuid,
  p_status      text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text := public.current_app_role();
  v_prev text;
BEGIN
  IF auth.uid() IS NULL OR v_role IS NULL OR v_role NOT IN ('volunteer', 'coordinator') THEN
    RAISE EXCEPTION 'Unauthorized: responder role required';
  END IF;

  IF p_status NOT IN ('reported', 'dispatched', 'resolved') THEN
    RAISE EXCEPTION 'Invalid status: %', p_status;
  END IF;

  SELECT status INTO v_prev FROM public.incidents WHERE id = p_incident_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Incident not found';
  END IF;

  UPDATE public.incidents SET status = p_status WHERE id = p_incident_id;

  INSERT INTO public.audit_log (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), v_role, 'status_change', 'incident', p_incident_id::text,
          jsonb_build_object('from', v_prev, 'to', p_status));
END;
$$;

REVOKE ALL ON FUNCTION public.update_incident_status(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_incident_status(uuid, text) TO authenticated;
