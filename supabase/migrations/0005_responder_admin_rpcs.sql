-- =============================================================================
-- 0005_responder_admin_rpcs.sql
-- Coordinator-only RPC for verifying incidents, overriding priority/categories,
-- and clearing/flagging human review, with append-only audit logging.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.coordinator_update_incident(
  p_incident_id        uuid,
  p_priority           text DEFAULT NULL,
  p_is_verified        boolean DEFAULT NULL,
  p_needs_human_review boolean DEFAULT NULL,
  p_categories         text[] DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text := public.current_app_role();
  v_prev public.incidents%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR v_role IS DISTINCT FROM 'coordinator' THEN
    RAISE EXCEPTION 'Unauthorized: coordinator role required';
  END IF;

  IF p_priority IS NOT NULL AND p_priority NOT IN ('critical', 'high', 'moderate') THEN
    RAISE EXCEPTION 'Invalid priority: %', p_priority;
  END IF;

  IF p_categories IS NOT NULL AND NOT public.categories_are_valid(p_categories) THEN
    RAISE EXCEPTION 'Invalid categories';
  END IF;

  SELECT * INTO v_prev FROM public.incidents WHERE id = p_incident_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Incident not found';
  END IF;

  UPDATE public.incidents
  SET
    priority           = COALESCE(p_priority, priority),
    is_verified        = COALESCE(p_is_verified, is_verified),
    needs_human_review = COALESCE(p_needs_human_review, needs_human_review),
    categories         = COALESCE(p_categories, categories)
  WHERE id = p_incident_id;

  INSERT INTO public.audit_log (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (
    auth.uid(),
    v_role,
    'coordinator_override',
    'incident',
    p_incident_id::text,
    jsonb_build_object(
      'priority', jsonb_build_object('from', v_prev.priority, 'to', COALESCE(p_priority, v_prev.priority)),
      'is_verified', jsonb_build_object('from', v_prev.is_verified, 'to', COALESCE(p_is_verified, v_prev.is_verified)),
      'needs_human_review', jsonb_build_object('from', v_prev.needs_human_review, 'to', COALESCE(p_needs_human_review, v_prev.needs_human_review)),
      'categories', jsonb_build_object('from', v_prev.categories, 'to', COALESCE(p_categories, v_prev.categories))
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.coordinator_update_incident(uuid, text, boolean, boolean, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.coordinator_update_incident(uuid, text, boolean, boolean, text[]) TO authenticated;
