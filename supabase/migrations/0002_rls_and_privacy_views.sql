-- =============================================================================
-- 0002_rls_and_privacy_views.sql
-- Strict Row-Level Security ensuring phone numbers, exact locations, and
-- private photos are visible ONLY to volunteers and coordinators.
-- Never grants DELETE to citizens or volunteers.
-- =============================================================================

-- Role lookup helpers (SECURITY DEFINER avoids recursive RLS evaluation)
CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.user_roles WHERE user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_responder()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_app_role() IN ('volunteer', 'coordinator'), false);
$$;

CREATE OR REPLACE FUNCTION public.is_coordinator()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_app_role() = 'coordinator', false);
$$;

REVOKE ALL ON FUNCTION public.current_app_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_app_role() TO authenticated;
REVOKE ALL ON FUNCTION public.is_responder() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_responder() TO authenticated;
REVOKE ALL ON FUNCTION public.is_coordinator() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_coordinator() TO authenticated;

-- Enable RLS on ALL public tables
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.triage_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incidents_private ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports_private ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.duplicate_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submission_rate_limits ENABLE ROW LEVEL SECURITY;

-- user_roles: users see only their own role; coordinators see all
DROP POLICY IF EXISTS user_roles_read_own ON public.user_roles;
CREATE POLICY user_roles_read_own ON public.user_roles
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id OR public.is_coordinator());

-- triage_config: responders can read; coordinators can update
DROP POLICY IF EXISTS triage_config_read_responder ON public.triage_config;
CREATE POLICY triage_config_read_responder ON public.triage_config
  FOR SELECT TO authenticated
  USING (public.is_responder());

DROP POLICY IF EXISTS triage_config_update_coord ON public.triage_config;
CREATE POLICY triage_config_update_coord ON public.triage_config
  FOR UPDATE TO authenticated
  USING (public.is_coordinator())
  WITH CHECK (public.is_coordinator());

-- incidents: public sees non-archived public-safe rows (fuzzed coords, redacted summary)
-- Split so anon never triggers is_coordinator() (which requires authenticated role).
DROP POLICY IF EXISTS incidents_read_public ON public.incidents;
DROP POLICY IF EXISTS incidents_read_public_active ON public.incidents;
CREATE POLICY incidents_read_public_active ON public.incidents
  FOR SELECT TO anon, authenticated
  USING (is_archived = false);

DROP POLICY IF EXISTS incidents_read_coord_archived ON public.incidents;
CREATE POLICY incidents_read_coord_archived ON public.incidents
  FOR SELECT TO authenticated
  USING (public.is_coordinator());

-- incidents_private: ONLY volunteers & coordinators
DROP POLICY IF EXISTS incidents_private_read_responder ON public.incidents_private;
CREATE POLICY incidents_private_read_responder ON public.incidents_private
  FOR SELECT TO authenticated
  USING (public.is_responder());

-- reports: ONLY volunteers & coordinators (citizens use track_report RPC with secret token)
DROP POLICY IF EXISTS reports_read_responder ON public.reports;
CREATE POLICY reports_read_responder ON public.reports
  FOR SELECT TO authenticated
  USING (public.is_responder());

-- reports_private: ONLY volunteers & coordinators (contains phone, exact coords, photo path)
DROP POLICY IF EXISTS reports_private_read_responder ON public.reports_private;
CREATE POLICY reports_private_read_responder ON public.reports_private
  FOR SELECT TO authenticated
  USING (public.is_responder());

-- duplicate_links: ONLY volunteers & coordinators
DROP POLICY IF EXISTS duplicate_links_read_responder ON public.duplicate_links;
CREATE POLICY duplicate_links_read_responder ON public.duplicate_links
  FOR SELECT TO authenticated
  USING (public.is_responder());

-- audit_log: ONLY coordinators
DROP POLICY IF EXISTS audit_log_read_coord ON public.audit_log;
CREATE POLICY audit_log_read_coord ON public.audit_log
  FOR SELECT TO authenticated
  USING (public.is_coordinator());

-- submission_rate_limits: intentionally NO policies for anon/authenticated (service_role only)

-- Public projection view with security_invoker so RLS is always enforced
CREATE OR REPLACE VIEW public.incidents_public
WITH (security_invoker = true) AS
SELECT
  id,
  status,
  priority,
  categories,
  is_verified,
  needs_human_review,
  safety_override,
  triage_status,
  ai_confidence,
  report_count,
  approx_lat,
  approx_lng,
  area_label,
  primary_summary_redacted,
  created_at,
  updated_at
FROM public.incidents
WHERE is_archived = false;

-- Explicit table grants (RLS still enforces row visibility per role)
REVOKE ALL ON TABLE public.submission_rate_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.submission_rate_limits TO service_role;

GRANT SELECT ON public.incidents TO anon, authenticated;
GRANT SELECT ON public.incidents_public TO anon, authenticated;

GRANT SELECT ON public.user_roles,
                public.triage_config,
                public.incidents_private,
                public.reports,
                public.reports_private,
                public.duplicate_links,
                public.audit_log
  TO authenticated;
GRANT UPDATE ON public.triage_config TO authenticated;

-- Enable Supabase Realtime on incidents table for live Command Map updates
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.incidents;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
