-- =============================================================================
-- 0004_storage_and_settings.sql
-- Private Storage bucket for compressed, EXIF-stripped incident photos.
-- Only authenticated volunteers and coordinators can read stored photos via
-- short-lived signed URLs.
-- =============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'incident-photos',
  'incident-photos',
  false,
  2097152, -- 2 MiB max (client compresses to <=250 KB)
  ARRAY['image/jpeg', 'image/webp', 'image/png']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Only volunteers & coordinators can read photos from the private bucket
DROP POLICY IF EXISTS incident_photos_read_responder ON storage.objects;
CREATE POLICY incident_photos_read_responder ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'incident-photos' AND public.is_responder());

-- Note: Citizen photo uploads are routed through the submit-report Edge Function
-- using service_role so unauthenticated users cannot browse or overwrite objects.
