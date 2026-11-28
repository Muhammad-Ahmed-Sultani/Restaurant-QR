# Restaurant QR ordering system

Read `SRS.md` first, every session. It is the single source of truth. If a request
conflicts with it, stop and ask. Do not copy it here.

## Rules
- This is a PROTOTYPE. Stay inside the phase you were asked to build (SRS section 14).
  No extra features, no hardening, no new libraries without a stated reason.
- Every business table needs `restaurant_id`. No names or currency hardcoded; settings via `parseSettings`.
- Logo, colours, fonts live only in `src/brands/<slug>` (`brandView(slug)`); components hold no brand values.
- `SUPABASE_SERVICE_ROLE_KEY` is server-only: only `src/lib/supabase/admin.ts` (app) and `scripts/lib/admin-client.ts` (CLI); never in a client component.
- Customer routes validate `qr_token` and read prices from the database.
- Env validation happens when a client is created, never on import (the app builds without real keys).
- Schema changes = a new file in `supabase/migrations/`, then `db:push`, `db:types`, `verify:rls`.
  New tables need `restaurant_id`, RLS, policies and explicit GRANTs (nothing is auto-granted).
- Staff auth: `src/proxy.ts` (Next 16 "proxy") routes pages by role and skips Server Action POSTs, so EVERY
  action checks the session itself (`getCounterStaff`, `getOwnerForAction`). Always `getUser()`, never `getSession()`.
- Counter alarms: rules only in `src/lib/alarms.ts`; the diner's bill / thank-you / new-scan rules only in
  `src/lib/diner-visit.ts` (SRS 8.1). Both tested. Alarm colours are fixed, never the brand.
- Server functions run in `hnd1` (`vercel.json`), next to the Supabase database (ap-northeast-1).
- Order and request status changes are conditional UPDATEs on the expected status
  (`src/lib/counter/operations.ts`). Never write unconditional status updates.
- Visits: customer writes go through `place_order()`, `customer_send_message()`,
  `customer_request_service()` (all lock the open visit via `lock_open_visit()`); closing goes
  through `close_visit(visit, confirmed_order_ids)`. Trigger `require_open_visit` refuses
  messages/requests into a closed visit. New DB functions: explicit GRANTs, none for `anon`.
- Insights (A-06): numbers only from the `insights_*` DB functions (owner check inside, one jsonb each,
  never row-limited). Dates via `src/lib/insights.ts` + settings `timezone`/`business_day_start_hour`,
  never the server's or browser's zone. `ref_no` is set by a trigger; sample rows have `is_sample`.
- Never print secrets. Never run `supabase db reset` or `supabase start` (no Docker).

## Commands (PowerShell 5.1: chain with `;`, not `&&`)
- `npm run dev` : start dev server (http://localhost:3000)
- `npm run lint` : ESLint; `npm run typecheck` : `tsc --noEmit`
- `npm run build` : production build
- `npm run db:push` : apply new migrations to the hosted project (Management API)
- `npm run db:types` : regenerate `src/lib/database.types.ts`
- `npm run seed` : demo restaurant, tables, menu, owner + counter users (idempotent)
- `npm run seed:history` : ~90 days of sample bills (`-- --remove` deletes only sample rows)
- `npm run verify:rls` : prove restaurant isolation with real sessions; must print all PASS
- `npm run verify:insights` : Insights numbers vs an independent calculation; must print all PASS
- `npm run test` : unit tests (`src/lib/*.test.ts`); `npm run test:race` : concurrency checks (dev server running)

Lint, typecheck and build must all pass before a session ends.
