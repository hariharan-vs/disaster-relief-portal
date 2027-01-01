-- =============================================================================
-- seed_chennai.sql
-- Realistic demo flood & cyclone incidents across Greater Chennai
-- (English, Tamil, and Tanglish). Safe to run repeatedly (idempotent IDs).
-- =============================================================================

DO $$
DECLARE
  v_now timestamptz := now();
BEGIN
  INSERT INTO public.incidents (
    id, status, priority, categories, is_verified, needs_human_review,
    safety_override, triage_status, ai_confidence, report_count,
    approx_lat, approx_lng, area_label, primary_summary_redacted,
    created_at, updated_at
  ) VALUES
  (
    '10000000-0000-4000-8000-000000000001', 'reported', 'critical',
    ARRAY['rescue','medical'], true, false, true, 'completed', 0.94, 4,
    public.fuzz_coord(12.9788), public.fuzz_coord(80.2209), 'Velachery',
    'Ground floor submerged near Vijayanagar bus stand. Elderly couple and infant trapped on terrace, oxygen cylinder running low.',
    v_now - interval '14 minutes', v_now - interval '3 minutes'
  ),
  (
    '10000000-0000-4000-8000-000000000002', 'dispatched', 'critical',
    ARRAY['rescue'], true, false, true, 'completed', 0.91, 3,
    public.fuzz_coord(13.0213), public.fuzz_coord(80.2231), 'Saidapet',
    'Adyar river bank overflowing near Jones Road subway. 6 residents stranded on first-floor balcony, water rising fast.',
    v_now - interval '32 minutes', v_now - interval '8 minutes'
  ),
  (
    '10000000-0000-4000-8000-000000000003', 'reported', 'critical',
    ARRAY['medical','rescue'], false, true, true, 'needs_review', 0.54, 2,
    public.fuzz_coord(12.9647), public.fuzz_coord(80.1961), 'Madipakkam',
    'வேளச்சேரி மெயின் ரோடு அருகில் தண்ணீர் கழுத்தளவு உள்ளது. கர்ப்பிணிப் பெண்ணுக்கு மருத்துவ உதவி தேவை, காப்பாற்றுங்க.',
    v_now - interval '19 minutes', v_now - interval '19 minutes'
  ),
  (
    '10000000-0000-4000-8000-000000000004', 'reported', 'critical',
    ARRAY['rescue','infrastructure'], false, true, true, 'needs_review', 0.58, 1,
    public.fuzz_coord(12.9249), public.fuzz_coord(80.1000), 'Tambaram',
    'Mudichur road kitta current wire thannila vizhundhuruku, children trapped inside compound wall. Current shock danger!',
    v_now - interval '9 minutes', v_now - interval '9 minutes'
  ),
  (
    '10000000-0000-4000-8000-000000000005', 'reported', 'high',
    ARRAY['medical'], true, false, false, 'completed', 0.88, 2,
    public.fuzz_coord(13.0418), public.fuzz_coord(80.2341), 'T. Nagar',
    'Diabetic patient stranded inside flooded apartment near Usman Road flyover. Insulin stock exhausted; boat access needed.',
    v_now - interval '47 minutes', v_now - interval '25 minutes'
  ),
  (
    '10000000-0000-4000-8000-000000000006', 'dispatched', 'high',
    ARRAY['food_water'], true, false, false, 'completed', 0.90, 5,
    public.fuzz_coord(12.9010), public.fuzz_coord(80.2279), 'Sholinganallur',
    'Over 40 families sheltering at community hall near OMR junction have no drinking water or baby formula since last night.',
    v_now - interval '1 hour 15 minutes', v_now - interval '20 minutes'
  ),
  (
    '10000000-0000-4000-8000-000000000007', 'reported', 'high',
    ARRAY['infrastructure','rescue'], false, false, false, 'completed', 0.81, 2,
    public.fuzz_coord(13.1186), public.fuzz_coord(80.2330), 'Perambur',
    'Large banyan tree uprooted by cyclone winds blocking arterial road and leaning on two-storey house roof.',
    v_now - interval '55 minutes', v_now - interval '55 minutes'
  ),
  (
    '10000000-0000-4000-8000-000000000008', 'reported', 'high',
    ARRAY['food_water','medical'], false, true, false, 'ai_failed', NULL, 1,
    public.fuzz_coord(13.0067), public.fuzz_coord(80.2206), 'Guindy',
    'கிண்டி தொழிற்பேட்டை அருகில் 15 தொழிலாளர்கள் குடிநீர் மற்றும் உணவு இன்றி சிக்கி உள்ளனர். ஒருவருக்கு காய்ச்சல்.',
    v_now - interval '24 minutes', v_now - interval '24 minutes'
  ),
  (
    '10000000-0000-4000-8000-000000000009', 'dispatched', 'high',
    ARRAY['rescue'], true, false, false, 'completed', 0.85, 3,
    public.fuzz_coord(13.0339), public.fuzz_coord(80.2619), 'Mylapore',
    'Knee-to-waist deep water near Luz Church Road; three hostel students unable to evacuate flooded ground floor.',
    v_now - interval '1 hour 40 minutes', v_now - interval '35 minutes'
  ),
  (
    '10000000-0000-4000-8000-000000000010', 'reported', 'high',
    ARRAY['infrastructure'], false, false, false, 'completed', 0.79, 2,
    public.fuzz_coord(13.0002), public.fuzz_coord(80.2668), 'Besant Nagar',
    'Transformer pole tilted near Elliot Beach avenue after gusts; entire block without power and live sparks noticed earlier.',
    v_now - interval '1 hour 5 minutes', v_now - interval '1 hour 5 minutes'
  ),
  (
    '10000000-0000-4000-8000-000000000011', 'reported', 'moderate',
    ARRAY['food_water'], true, false, false, 'completed', 0.84, 2,
    public.fuzz_coord(13.0012), public.fuzz_coord(80.2565), 'Adyar',
    'Drinking water packets and dry rations needed for 12 senior citizens staying in an apartment block off LB Road.',
    v_now - interval '2 hours 10 minutes', v_now - interval '1 hour 30 minutes'
  ),
  (
    '10000000-0000-4000-8000-000000000012', 'reported', 'moderate',
    ARRAY['infrastructure'], false, false, false, 'completed', 0.77, 1,
    public.fuzz_coord(13.0850), public.fuzz_coord(80.2101), 'Anna Nagar',
    'Heavy waterlogging around 2nd Avenue roundabout; ambulances taking detour through side lanes.',
    v_now - interval '2 hours 25 minutes', v_now - interval '2 hours 25 minutes'
  ),
  (
    '10000000-0000-4000-8000-000000000013', 'dispatched', 'moderate',
    ARRAY['food_water'], true, false, false, 'completed', 0.86, 1,
    public.fuzz_coord(13.0382), public.fuzz_coord(80.1565), 'Porur',
    'Porur lake side street la power illa, drinking water mudinjiduchu. 8 families need cans urgently.',
    v_now - interval '2 hours 40 minutes', v_now - interval '45 minutes'
  ),
  (
    '10000000-0000-4000-8000-000000000014', 'resolved', 'high',
    ARRAY['rescue'], true, false, false, 'completed', 0.92, 3,
    public.fuzz_coord(13.0732), public.fuzz_coord(80.2609), 'Egmore',
    'Passengers evacuated from flooded underpass near Egmore station by NDRF boat team; road barricaded.',
    v_now - interval '4 hours 10 minutes', v_now - interval '50 minutes'
  ),
  (
    '10000000-0000-4000-8000-000000000015', 'resolved', 'moderate',
    ARRAY['infrastructure'], true, false, false, 'completed', 0.83, 1,
    public.fuzz_coord(13.0054), public.fuzz_coord(80.2512), 'Adyar',
    'Fallen neem branch cleared from Sardar Patel Road service lane; traffic moving slowly.',
    v_now - interval '5 hours', v_now - interval '1 hour 10 minutes'
  ),
  (
    '10000000-0000-4000-8000-000000000016', 'reported', 'moderate',
    ARRAY['medical'], false, true, false, 'needs_review', 0.52, 1,
    public.fuzz_coord(12.9899), public.fuzz_coord(80.2008), 'Guindy',
    'Mild asthma patient needs inhaler refill near Kathipara cloverleaf residential lane; water ankle deep.',
    v_now - interval '1 hour 50 minutes', v_now - interval '1 hour 50 minutes'
  ),
  (
    '10000000-0000-4000-8000-000000000017', 'reported', 'critical',
    ARRAY['rescue'], false, false, true, 'completed', 0.89, 2,
    public.fuzz_coord(12.9482), public.fuzz_coord(80.1398), 'Tambaram',
    'West Tambaram railway colony ground floor completely flooded; two children stuck on bunk bed, cannot swim.',
    v_now - interval '22 minutes', v_now - interval '12 minutes'
  ),
  (
    '10000000-0000-4000-8000-000000000018', 'dispatched', 'critical',
    ARRAY['medical'], true, false, true, 'completed', 0.90, 2,
    public.fuzz_coord(13.0981), public.fuzz_coord(80.2414), 'Perambur',
    'Unconscious elderly man found after water entered house near Sembium; family waiting for ambulance boat.',
    v_now - interval '28 minutes', v_now - interval '10 minutes'
  )
  ON CONFLICT (id) DO NOTHING;

  -- Matching exact coordinates in private table (visible only to responders)
  INSERT INTO public.incidents_private (incident_id, exact_lat, exact_lng) VALUES
    ('10000000-0000-4000-8000-000000000001', 12.9788, 80.2209),
    ('10000000-0000-4000-8000-000000000002', 13.0213, 80.2231),
    ('10000000-0000-4000-8000-000000000003', 12.9647, 80.1961),
    ('10000000-0000-4000-8000-000000000004', 12.9249, 80.1000),
    ('10000000-0000-4000-8000-000000000005', 13.0418, 80.2341),
    ('10000000-0000-4000-8000-000000000006', 12.9010, 80.2279),
    ('10000000-0000-4000-8000-000000000007', 13.1186, 80.2330),
    ('10000000-0000-4000-8000-000000000008', 13.0067, 80.2206),
    ('10000000-0000-4000-8000-000000000009', 13.0339, 80.2619),
    ('10000000-0000-4000-8000-000000000010', 13.0002, 80.2668),
    ('10000000-0000-4000-8000-000000000011', 13.0012, 80.2565),
    ('10000000-0000-4000-8000-000000000012', 13.0850, 80.2101),
    ('10000000-0000-4000-8000-000000000013', 13.0382, 80.1565),
    ('10000000-0000-4000-8000-000000000014', 13.0732, 80.2609),
    ('10000000-0000-4000-8000-000000000015', 13.0054, 80.2512),
    ('10000000-0000-4000-8000-000000000016', 12.9899, 80.2008),
    ('10000000-0000-4000-8000-000000000017', 12.9482, 80.1398),
    ('10000000-0000-4000-8000-000000000018', 13.0981, 80.2414)
  ON CONFLICT (incident_id) DO NOTHING;

  -- Sample trackable demo reports (tracking code DR-DEMO01 works on /track!)
  INSERT INTO public.reports (
    id, client_submission_id, tracking_token_hash, tracking_short_code,
    incident_id, description, language_hint, categories, ai_categories,
    priority, ai_priority, ai_confidence, triage_status, safety_override,
    safety_matched_terms, is_verified, needs_human_review, area_label,
    approx_lat, approx_lng, created_at
  ) VALUES
  (
    '20000000-0000-4000-8000-000000000001',
    '30000000-0000-4000-8000-000000000001',
    encode(extensions.digest('DR-DEMO01', 'sha256'), 'hex'),
    'DR-DEMO01',
    '10000000-0000-4000-8000-000000000001',
    'Ground floor submerged near Vijayanagar bus stand. Elderly couple and infant trapped on terrace, oxygen cylinder running low.',
    'en', ARRAY['rescue','medical'], ARRAY['rescue','medical'],
    'critical', 'critical', 0.94, 'completed', true, ARRAY['trapped','oxygen'],
    true, false, 'Velachery',
    public.fuzz_coord(12.9788), public.fuzz_coord(80.2209),
    v_now - interval '14 minutes'
  ),
  (
    '20000000-0000-4000-8000-000000000002',
    '30000000-0000-4000-8000-000000000002',
    encode(extensions.digest('DR-DEMO02', 'sha256'), 'hex'),
    'DR-DEMO02',
    '10000000-0000-4000-8000-000000000006',
    'Over 40 families sheltering at community hall near OMR junction have no drinking water or baby formula since last night.',
    'en', ARRAY['food_water'], ARRAY['food_water'],
    'high', 'high', 0.90, 'completed', false, ARRAY[]::text[],
    true, false, 'Sholinganallur',
    public.fuzz_coord(12.9010), public.fuzz_coord(80.2279),
    v_now - interval '1 hour 15 minutes'
  ),
  (
    '20000000-0000-4000-8000-000000000003',
    '30000000-0000-4000-8000-000000000003',
    encode(extensions.digest('DR-DEMO03', 'sha256'), 'hex'),
    'DR-DEMO03',
    '10000000-0000-4000-8000-000000000003',
    'வேளச்சேரி மெயின் ரோடு அருகில் தண்ணீர் கழுத்தளவு உள்ளது. கர்ப்பிணிப் பெண்ணுக்கு மருத்துவ உதவி தேவை, காப்பாற்றுங்க.',
    'ta', ARRAY['medical','rescue'], ARRAY['medical','rescue'],
    'critical', 'critical', 0.54, 'needs_review', true, ARRAY['காப்பாற்றுங்க','கர்ப்பிணி'],
    false, true, 'Madipakkam',
    public.fuzz_coord(12.9647), public.fuzz_coord(80.1961),
    v_now - interval '19 minutes'
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.reports_private (report_id, exact_lat, exact_lng, phone, photo_path) VALUES
    ('20000000-0000-4000-8000-000000000001', 12.97882, 80.22091, '+91 98400 00001', NULL),
    ('20000000-0000-4000-8000-000000000002', 12.90105, 80.22794, '+91 98400 00002', NULL),
    ('20000000-0000-4000-8000-000000000003', 12.96472, 80.19613, '+91 98400 00003', NULL)
  ON CONFLICT (report_id) DO NOTHING;
END $$;
