# Disaster Relief & Emergency Mapping Portal

Real-time, mobile-first web app where citizens report emergencies during floods and cyclones (without creating an account), and volunteers monitor and prioritise incidents on a live map.

> **Emergency Notice:** This portal does **not** replace calling **112** (National Emergency), **1070** (State Disaster Helpline), or **1077** (District Control).

## Live Demo

- **Frontend (GitHub Pages):** https://hariharan-vs.github.io/disaster-relief-portal/
- **Demo tracking codes:** `DR-DEMO01`, `DR-DEMO02`, `DR-DEMO03`

## Stack

- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS v4
- **Map:** Leaflet, OpenStreetMap, `leaflet.markercluster`
- **Backend:** Supabase (Postgres 17 + `pgvector`, Row-Level Security, Storage, Realtime, Edge Functions)

## Key Features Included

- **Emergency Intake Form (`/report`)**: text description (English, Tamil, Tanglish), Web Speech API voice dictation (`en-IN` / `ta-IN` with offline/unsupported fallback), client-side compressed photo upload (strips EXIF GPS), GPS + manual Leaflet pin drop, optional private phone number.
- **No-Account Tracking (`/track`)**: lookup by `DR-XXXXXX` tracking code with status stepper (`Reported` → `Dispatched` → `Resolved`) and local recent-reports history.
- **Live Command Map (`/`)**: colour-coded clustered live pins, filters (priority, category, status, verification, search), and priority-ranked list backed by Supabase Realtime.
- **Responder & Coordinator Console (`/admin`)**: Supabase Auth login (`volunteer` / `coordinator` roles from `public.user_roles`). Volunteers update status (`Reported` → `Dispatched` → `Resolved`) and view exact coordinates, private phone numbers, and signed photo URLs. Coordinators can also verify/unverify, flag/clear review, override priority and categories, and inspect the audit log.

## Accessing `/admin` (Volunteer / Coordinator Login)

1. In Supabase Dashboard → **Authentication → Users**, click **Add user** (email + password, auto-confirm).
2. Copy the user's UUID and run this in **SQL Editor**:
   ```sql
   INSERT INTO public.user_roles (user_id, role)
   VALUES ('YOUR_USER_UUID', 'coordinator')
   ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role;
   ```
   Use `'volunteer'` instead of `'coordinator'` for status-update-only accounts.
3. Open `https://hariharan-vs.github.io/disaster-relief-portal/admin` and sign in.
- **Privacy & Security**:
  - Public map/API (`incidents_public`) exposes only ~400 m snapped coordinates and phone-redacted summaries.
  - Exact coordinates, phone numbers, and uploaded photos (`incident-photos` private bucket) live behind role-checked RLS (`reports_private`, `incidents_private`).
  - `submit-report` Edge Function validates inputs, enforces per-IP rate limiting (`429`), and guarantees idempotency via `UNIQUE(client_submission_id)`.

## Local Setup

1. Clone this repository and install frontend dependencies:
   ```bash
   cd web
   npm install
   ```
2. Copy `web/.env.example` to `web/.env` and fill in your Supabase project URL and publishable key (leave blank to run in clearly-labelled Local Demo Mode using browser storage):
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```
3. Run locally:
   ```bash
   npm run dev
   ```
4. Database setup (on a new Supabase project): run `supabase/migrations/0001` through `0004`, run `supabase/seed/seed_chennai.sql`, deploy `supabase/functions/submit-report` (`--no-verify-jwt`), and set a strong random `RATE_LIMIT_SALT` secret in Supabase Edge Function secrets.

## Security Note

Never commit `web/.env`, service-role keys, or `SUPABASE_SECRET_KEY`. Only the public `VITE_SUPABASE_URL` and `sb_publishable_*` publishable key are shipped to the browser (configured as GitHub Actions repository variables for Pages builds).
