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

First-time database setup against your hosted Supabase project (no Docker needed):

```powershell
npm run db:push      # apply supabase/migrations
npm run seed         # demo restaurant, 6 tables, menu, staff users; prints customer URLs
npm run verify:rls   # must end with "All RLS checks passed."
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on http://localhost:3000 |
| `npm run lint` / `typecheck` / `build` | ESLint, `tsc --noEmit`, production build |
| `npm run db:push` | Applies new files in `supabase/migrations/` to the hosted project |
| `npm run db:types` | Regenerates `src/lib/database.types.ts` from the hosted schema |
| `npm run seed` | Creates the demo restaurant (idempotent, safe to run again) |
| `npm run verify:rls` | Proves restaurant isolation with real user sessions, then cleans up |
| `npm run test` | Unit tests (`node:test` through tsx): customer order status and counter board logic |
| `npm run test:race` | Concurrency checks against the real database (needs `npm run dev` running): accept vs customer cancel, double +5 min, order vs Close table. Cleans up after itself |

All scripts load `.env.local` themselves. `db:push` and `db:types` use the Supabase Management API with `SUPABASE_ACCESS_TOKEN`; applied migrations are recorded in `supabase_migrations.schema_migrations`, the same table the Supabase CLI uses.

## Demo logins

`npm run seed` creates two staff accounts for the "Demo Restaurant":

| Email | Role | Lands on |
|---|---|---|
| `owner@demo.test` | owner | `/admin` (can also open `/counter`) |
| `counter@demo.test` | counter | `/counter` |

The password is `DEMO_STAFF_PASSWORD` in `.env.local`. If it is missing, the seed generates one and appends it there.

## Admin panel (owner only)

Log in as `owner@demo.test` and open `/admin`. The sidebar (a menu button on phones) links to:

| Page | What you can do |
|---|---|
| Dashboard | Counts of categories, items and tables; quick links |
| Menu `/admin/menu` | Add, rename, hide, reorder and delete categories; add, edit, reorder and delete items; photo upload; **Out of stock** switch (saves instantly) |
| Tables `/admin/tables` | Add a table by label, see its QR and customer link (Copy button), activate or deactivate, regenerate the QR token, delete |
| Print QR `/admin/tables/print` | A4 sheet, 2 x 3 cards per page, one per **active** table. Click Print; choose A4 and turn off headers and footers |
| Settings `/admin/settings` | Name, logo, colour, currency symbol, every feature switch, wait-time presets, grace minutes, payment note |

Notes:

- All admin reads and writes use the logged-in staff client and server actions with zod validation, so RLS stays in force. The service-role key is not used under `/admin`.
- A category with items, or a table with visit history, cannot be deleted. Hide or deactivate it instead.
- Regenerating a table's token invalidates the printed QR code. Reprint that card.
- Photos and the logo are shrunk in the browser to at most 1200 px wide (600 px for the logo) and stored in `menu-images/{restaurant_id}/`. JPG, PNG or WebP, up to 5 MB.
- The brand colour, name and logo come from the restaurant row and also style the admin panel.

## Customer app (`/t/{token}`)

What a diner sees after scanning a table's QR code. No login; the QR token is the only key.

Try it:

1. `npm run seed` and copy a customer URL it prints, for example `http://localhost:3000/t/...` for T1.
2. Open it on a phone, or in a desktop browser with the device toolbar at about 390 px wide. (To test from a real phone, set `NEXT_PUBLIC_APP_URL` to your computer's LAN address and open that.)
3. Add dishes, adjust quantities, open the cart, add a special request and tap **Place order**. The Orders tab shows "Order received ✅ Waiting for confirmation".
4. Open `/counter` in another window (see below), accept the order and watch the customer screen update on its own.

How it works:

- The page is rendered on the server (menu included), then the browser takes over. A skeleton shows while it loads.
- All customer data goes through `/api/t/[token]/...` (`menu`, `orders`, `orders/[orderId]/cancel`). These routes use the service role, resolve the token to one table and restaurant, and scope every query to them. Responses are `Cache-Control: no-store`. An unknown or inactive token gives a generic 404.
- Orders are written only by the database function `place_order()` (migration `20261125120000_place_order.sql`). It reads names and prices from `menu_items`, rejects the whole order if any item is unavailable or from another restaurant, creates the table's visit on the first order, and computes the total. The browser never sends prices.
- The cart lives in `localStorage` under `cart:{token}`. On load it is checked against the current menu; anything no longer available is removed with a message.
- Status text and countdown are derived on the phone from `accepted_at`, `ready_at` and server time (`src/lib/order-status.ts`, SRS 9.3). The Orders tab polls every 5 seconds, refetches when the page becomes visible again, and also refetches immediately on the Realtime broadcast `refresh` on channel `table:{token}`, which the server sends after an order or a cancel.
- Switches: the special-request box only appears if `order_notes_enabled`; Cancel only appears on pending orders if `customer_can_cancel_order`. The API enforces both.
- The brand colour, logo, name and currency symbol come from the restaurant row. Without a colour, a neutral green is used.

## Counter dashboard (`/counter`)

For the person at the counter laptop (role `counter` or `owner`). Built for 1280 px and wider; on a tablet the three areas become tabs.

Try the full order flow:

1. `npm run dev`, log in as `counter@demo.test` and open `/counter`. Tap **Start shift**: it turns on the new-order sound and asks the browser to keep the screen awake.
2. In a second window (or on a phone), open a customer URL from `npm run seed` and place an order. It appears under **New orders** within a few seconds with one chime.
3. **Accept**, then tap a preset (15 / 20 / 30 / 45 by default, from Settings) or type other minutes. The customer screen switches to "being prepared" with a countdown.
4. In **In progress**: **+5 min** adds five minutes; **Served** finishes the order. A ticket turns red and moves to the top once its ready time has passed.
5. Under **Open tables**, **Close table** after payment. If an order is not served yet, a dialog lists it and cancels it only after you confirm. The customer page then starts fresh.

What is on screen:

- Header: restaurant logo and name, connection state (Live / Reconnecting / Offline), sound on/off (remembered per browser), signed-in user, Admin link for owners, log out.
- New orders: table label, items and quantities, the special request highlighted, total and time since placed. **Reject** asks for confirmation.
- In progress: countdown from server time, ready time, **+5 min**, **Served**, **Cancel** (asks first).
- Open tables: one card per open visit with number of orders, running total (cancelled and rejected orders excluded), the served orders and **Close table**.
- A small notice appears when a customer cancels a pending order (only possible if the restaurant allows it).

How it works:

- The page is rendered on the server with the staff session, then kept live in the browser: Supabase Realtime `postgres_changes` on `orders` and `visits` filtered by `restaurant_id` (RLS applies to the staff session) triggers a refetch of `GET /api/counter/state`; it also polls every 10 seconds, refetches when the browser comes back online or the tab becomes visible, and resubscribes by itself after a disconnect. If the session expires, the page goes to `/login`.
- Actions are server actions (`src/app/counter/actions.ts`): counter or owner only, zod-validated, run with the staff client so RLS applies. Every status change is a single UPDATE that only matches the expected current status, so two screens (or a customer cancelling) can never overwrite each other; the loser sees a short message and the screen refreshes. **+5 min** also matches the ready time the screen showed, so a double tap adds five minutes once.
- Close table calls the database function `close_visit()` (migration `20261125130000_close_visit.sql`), which locks the visit and runs in one transaction. `place_order()` locks the open visit too, so an order arriving during a close goes into a new visit instead of a closed one.
- After every action the table's phones get the "refresh" broadcast, so the customer screen changes immediately.
- Sound: `public/sounds/new-order.wav`, generated by `npx tsx scripts/generate-chime.ts`. It plays once per genuinely new pending order; orders already there when the page loads, refetches and reconnects never ring again.

## Database and security

- Migrations live in `supabase/migrations/` (schema, security, realtime and storage). Never edit an applied migration; add a new file.
- Every business table has `restaurant_id`. Child rows use composite foreign keys `(parent_id, restaurant_id)`, so a row can never point at another restaurant's data.
- Row Level Security is on for every table. `current_restaurant_id()` and `current_staff_role()` look up the logged-in user in `staff`. Staff only see their own restaurant; menu, categories, tables and settings are owner-only writes.
- Privileges are granted explicitly: `anon` has no access to any table (customers go through server routes with the service role), `authenticated` gets only what its policies need.
- Storage bucket `menu-images` is public-read; only an owner can write, inside the folder named after their `restaurant_id`.
- `npm run verify:rls` is the proof. Run it after every schema or policy change.

## Environment variables

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon (public) key |
| `SUPABASE_SERVICE_ROLE_KEY` | Service-role key. Server only, never exposed to the browser |
| `NEXT_PUBLIC_APP_URL` | Public base URL used in QR codes (default `http://localhost:3000`) |
| `SUPABASE_ACCESS_TOKEN` | Personal access token for `db:push` / `db:types`. Scripts only |
| `SUPABASE_DB_PASSWORD` | Database password. Only needed if you use the Supabase CLI (`supabase link`) |
| `DEMO_STAFF_PASSWORD` | Password for the seeded demo staff. Generated by `npm run seed` if missing |

## Folder layout

```
SRS.md                      Requirements (source of truth)
CLAUDE.md                   Instructions for AI coding sessions
src/app/page.tsx            Developer index linking to every route
src/app/t/[token]/          Customer app page (server-rendered first view)
src/app/api/t/[token]/      Customer API: menu, orders, cancel (service role, token-scoped)
src/components/customer/    Customer UI: menu, cart sheet, order tickets, cart/orders hooks
src/lib/customer/           Server data access for customer routes + shared response types
src/lib/order-status.ts     Derived order status and countdown (+ order-status.test.ts)
src/app/login/              Staff login
src/app/counter/            Counter dashboard page + server actions
src/app/api/counter/state/  Counter state route (staff session, polled)
src/components/counter/     Counter UI: tickets, table cards, header, live-data and shift hooks
src/lib/counter/            Counter operations (conditional updates, close_visit) + shared types
src/lib/counter-board.ts    Sorting, overdue, countdown, totals, new-order detection (+ tests)
src/app/admin/              Admin panel (menu, tables, tables/print, settings) + server actions
src/components/admin/       Admin shell, QR code, image field, confirm dialog
src/app/api/health/         Health check route
src/components/ui/          shadcn/ui components
src/proxy.ts                Session refresh + role-based routing for /login, /counter, /admin
src/lib/auth.ts             getStaffSession / requireStaff (server only)
src/lib/settings.ts         Feature-switch schema + parseSettings (zod)
src/lib/tokens.ts           QR token generator
src/lib/database.types.ts   Generated by npm run db:types (do not edit)
src/lib/env.ts              Environment variable validation (zod)
src/lib/supabase/           client.ts (browser), server.ts (staff), admin.ts (service role)
supabase/migrations/        SQL migrations
scripts/                    db.ts, seed.ts, verify-rls.ts, race-test.ts, generate-chime.ts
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
