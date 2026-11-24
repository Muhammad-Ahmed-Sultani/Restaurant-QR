# Restaurant QR Ordering

A web system where each restaurant table has a unique QR code. Customers scan, view the menu, order and track the order; staff manage orders from a counter dashboard.
This is a prototype for pitching to restaurants. See `SRS.md` for the full requirements.

## Install and run

Requires Node.js 20 or newer.

```powershell
npm install
Copy-Item .env.example .env.local   # then fill in your Supabase values
npm run dev                         # http://localhost:3000
```

The app builds and runs without real Supabase values. Supabase clients only check the variables when they are created.

Other commands: `npm run lint`, `npm run typecheck`, `npm run build`.

## Environment variables

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon (public) key |
| `SUPABASE_SERVICE_ROLE_KEY` | Service-role key. Server only, never exposed to the browser |
| `NEXT_PUBLIC_APP_URL` | Public base URL used in QR codes (default `http://localhost:3000`) |

## Folder layout

```
SRS.md                      Requirements (source of truth)
CLAUDE.md                   Instructions for AI coding sessions
src/app/page.tsx            Developer index linking to every route
src/app/t/[token]/          Customer app
src/app/login/              Staff login
src/app/counter/            Counter dashboard
src/app/admin/              Admin panel (menu, tables, tables/print, settings)
src/app/api/health/         Health check route
src/components/ui/          shadcn/ui components
src/lib/env.ts              Environment variable validation (zod)
src/lib/supabase/           client.ts (browser), server.ts (staff), admin.ts (service role)
```

## Build phases

| Phase | Deliverable | Done when |
|---|---|---|
| **0. Setup** | Next.js + TS + Tailwind + shadcn/ui project, Supabase client wiring, `.env.example`, README with run steps | `npm run dev` shows a page; lint/typecheck/build pass |
| **1. Foundation** | SQL migrations for all tables, RLS, settings zod schema, seed script (demo restaurant, ~6 tables, ~3 categories, ~12 items, owner + counter users), staff login | Seed runs; login works; RLS verified with two restaurants |
| **2. Admin** | A-01 … A-05 | Owner can build a menu, add tables, print QR sheet, toggle switches |
| **3. Customer app** | C-01 … C-09, C-12 | Scan a real QR on a phone → order → see countdown and auto-changing status |
| **4. Counter dashboard** | K-01 … K-06, K-09, K-10 | Order from phone appears on laptop with sound; accept → served → close works |
| **5. Chat + requests** | C-10, C-11, K-07, K-08 | Chat, waiter and bill requests work both ways, respect switches |
| **6. Demo polish** | Branding pass, empty/error states, PWA manifest, demo data, short demo script in README | A 5-minute pitch demo runs without a hitch |
