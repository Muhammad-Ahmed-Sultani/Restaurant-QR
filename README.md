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
| `npm run seed:history` | About 90 days of closed **sample** bills for the demo restaurant, for pitches (Insights). Adds nothing if sample data exists; `npm run seed:history -- --remove` deletes only sample rows |
| `npm run verify:rls` | Proves restaurant isolation with real user sessions (including the Insights functions), then cleans up |
| `npm run verify:insights` | Recomputes sales, bills, orders, items, charts and CSV lines from raw rows in TypeScript and compares them with the Insights functions for six date ranges; checks orders at 00:30, 04:59:59, 05:00 and past midnight on temporary records, then removes them |
| `npm run test` | Unit tests (`node:test` through tsx): brand colour contrast, customer order status, counter board logic, chat and request logic, Insights dates, ranges, bill totals and CSV |
| `npm run test:race` | Concurrency checks against the real database (needs `npm run dev` running): accept vs customer cancel, double +5 min, order vs Close table, ten identical waiter/bill taps, message/request/staff reply vs Close table, 24 orders at the same moment get distinct reference numbers. Cleans up after itself |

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
| Insights `/admin/insights` | Past sales: totals, charts, best and slowest sellers, every bill, download for Excel (see below) |
| Menu `/admin/menu` | Add, rename, hide, reorder and delete categories; add, edit, reorder and delete items; photo upload; **Out of stock** switch (saves instantly) |
| Tables `/admin/tables` | Add a table by label, see its QR and customer link (Copy button), activate or deactivate, regenerate the QR token, delete |
| Print QR `/admin/tables/print` | A4 sheet, 2 x 3 cards per page, one per **active** table. Click Print; choose A4 and turn off headers and footers |
| Settings `/admin/settings` | Name, currency symbol, every feature switch, wait-time presets, grace minutes, payment note; Insights switch, time zone and the hour the business day starts. Logo and colours are not here: see **Brands** |

Notes:

- All admin reads and writes use the logged-in staff client and server actions with zod validation, so RLS stays in force. The service-role key is not used under `/admin`.
- A category with items, or a table with visit history, cannot be deleted. Hide or deactivate it instead.
- Regenerating a table's token invalidates the printed QR code. Reprint that card.
- Photos are shrunk in the browser to at most 1200 px wide and stored in `menu-images/{restaurant_id}/`. JPG, PNG or WebP, up to 5 MB. The menu shows them as square crops.
- The name comes from the restaurant row; logo and colour come from the restaurant's brand (see **Brands**) and also style the admin panel.

## Customer app (`/t/{token}`)

What a diner sees after scanning a table's QR code. No login; the QR token is the only key.

Try it:

1. `npm run seed` and copy a customer URL it prints, for example `http://localhost:3000/t/...` for T1.
2. Open it on a phone, or in a desktop browser with the device toolbar at about 390 px wide. (To test from a real phone, set `NEXT_PUBLIC_APP_URL` to your computer's LAN address and open that.)
3. Add dishes, adjust quantities, tap **View your order**, add a special request and tap **Place order**. A confirmation shows for a few seconds and **Your orders** shows "Order received ✅ Waiting for confirmation".
4. Open `/counter` in another window (see below), accept the order and watch the customer screen update on its own.
5. Tap the round chat button (bottom left) and send a message; reply from the counter and watch the red unread badge. Tap **Call waiter**: "A waiter is on the way" shows for about five seconds and the button says **Waiter coming** until the counter taps **Seen**. Tap **Request bill**: a sheet shows the table total and payment note; **Confirm, bring the bill** sends it.

How it works:

- The page is rendered on the server (menu included), then the browser takes over. A skeleton shows while it loads.
- All customer data goes through `/api/t/[token]/...` (`menu`, `orders`, `orders/[orderId]/cancel`). These routes use the service role, resolve the token to one table and restaurant, and scope every query to them. Responses are `Cache-Control: no-store`. An unknown or inactive token gives a generic 404.
- Orders are written only by the database function `place_order()` (migration `20261125120000_place_order.sql`). It reads names and prices from `menu_items`, rejects the whole order if any item is unavailable or from another restaurant, creates the table's visit on the first order, and computes the total. The browser never sends prices.
- The cart lives in `localStorage` under `cart:{token}`. On load it is checked against the current menu; anything no longer available is removed with a message.
- Status text and countdown are derived on the phone from `accepted_at`, `ready_at` and server time (`src/lib/order-status.ts`, SRS 9.3). The orders poll every 5 seconds, refetches when the page becomes visible again, and also refetches immediately on the Realtime broadcast `refresh` on channel `table:{token}`, which the server sends after an order or a cancel.
- Layout: restaurant header, a sticky **Menu / Your orders** switch (with the category bar under it on the menu), and a fixed bottom bar with the cart bar (when the cart has items) above **Call waiter** and **Request bill**. The page keeps room for that bar, so it never covers dishes or totals. Add buttons are always in the right-hand column.
- Chat (C-10): `GET/POST /api/t/[token]/messages` and `POST .../messages/read`. Messages are 1 to 500 characters after trimming, shared by everyone at the table ("You" vs the restaurant's name, with times). A round floating button at the bottom left (the left edge has no Add buttons or totals) shows a red unread badge; it opens a full-screen chat over the page, and closing it (X, Escape or the phone's Back button) returns to exactly where the diner was. Opening the chat marks replies read. Enter sends; a failed send keeps the text and says why; a double tap sends once. The draft survives closing the chat. The chat input moves above the iOS keyboard (`visualViewport`); on Android the viewport meta `interactive-widget=resizes-content` does the same.
- Waiter and bill (C-11): `POST /api/t/[token]/requests` is idempotent while a request is open (the database allows one open request of each type per visit), so repeated taps create nothing new. After a request a confirmation card at the top leaves by itself after five seconds; the button keeps "Waiter coming" / "Bill coming" until the counter marks it seen. Request bill asks first in a sheet with the running total and payment note; with nothing to pay it says so and sends nothing.
- A first message or request creates the table's visit, exactly like a first order, through `customer_send_message()` and `customer_request_service()` (migration `20261125140000_chat_and_requests.sql`).
- One Realtime subscription per page (`use-table-channel.ts`) refetches orders, chat and requests on the "refresh" broadcast; each also polls every 5 seconds.
- Switches: the special-request box only appears if `order_notes_enabled`; Cancel only appears on pending orders if `customer_can_cancel_order`; the chat button only with `chat_enabled`; Call waiter and Request bill only with `call_waiter_enabled` / `request_bill_enabled`. Switch changes reach an open page within 5 seconds. The API enforces all of them (403).
- Name and currency symbol come from the restaurant row; logo, colours and fonts from its brand folder (see **Brands**). Motion is subtle and switched off when the phone asks for reduced motion.

## Brands

Each restaurant's logo, colours and fonts are set by us in code, not by the owner. They live in `src/brands/`, one folder per restaurant, chosen by the restaurant's `slug`. A restaurant without a folder gets the neutral default (`src/brands/default`: graphite, no logo, Geist). The customer pages, counter, admin panel and printed QR sheet all read the brand through `brandView(slug)` in `src/brands/index.ts`; components contain no restaurant-specific values.

Add a brand for a new restaurant:

1. Find its slug (`restaurants.slug`, for example `demo`).
2. Create `src/brands/<slug>/index.ts` and put the logo next to it (`logo.svg`, or a square PNG of at least 256 px). Copy `src/brands/demo/index.ts` as a start: set `primary` to the brand colour (`#rrggbb`) and, if wanted, a font from `next/font/google` with `variable: "--font-brand-display"` (headings, prices) or `"--font-brand-body"` (everything else) and `preload: false`.
3. Add it to the `BRANDS` list in `src/brands/index.ts` under its slug.
4. Open `/t/<token>` for one of its tables and check the menu, cart, orders and chat. Any colour works: text on and around it is darkened or switched to black or white automatically (`src/lib/brand-theme.ts`, tested in `brand-theme.test.ts`).

The old `logo_url` and `primary_color` columns stay in the database but are not used.

## Counter dashboard (`/counter`)

For the person at the counter laptop (role `counter` or `owner`). Built for 1280 px and wider; on a tablet the three areas become tabs.

Try the full order flow:

1. `npm run dev`, log in as `counter@demo.test` and open `/counter`. Tap **Start shift**: it turns on the new-order sound and asks the browser to keep the screen awake.
2. In a second window (or on a phone), open a customer URL from `npm run seed` and place an order. It appears under **New orders** within a few seconds with one chime.
3. **Accept**, then tap a preset (15 / 20 / 30 / 45 by default, from Settings) or type other minutes. The customer screen switches to "being prepared" with a countdown.
4. In **In progress**: **+5 min** adds five minutes; **Served** finishes the order. A ticket turns red and moves to the top once its ready time has passed.
5. Under **Open tables**, **Close table** after payment. If an order is not served yet, a dialog lists it and cancels only the listed orders after you confirm. If another order arrives while the dialog is open, nothing is cancelled and the dialog shows the new list ("The list changed"). The customer page then starts fresh, with no old orders, chat or requests.
6. Send a chat message and tap Waiter / Bill on the phone: a short "knock" sound plays (different from the order chime), the request appears in the amber **Requests** band and the table card shows "1 new message".

What is on screen:

- Header: restaurant logo and name, connection state (Live / Reconnecting / Offline), sound on/off (remembered per browser), signed-in user, Admin link for owners, log out.
- New orders: table label, items and quantities, the special request highlighted, total and time since placed. **Reject** asks for confirmation.
- In progress: countdown from server time, ready time, **+5 min**, **Served**, **Cancel** (asks first).
- Open tables: one card per open visit with number of orders, running total (cancelled and rejected orders excluded), the served orders and **Close table**.
- A small notice appears when a customer cancels a pending order (only possible if the restaurant allows it).
- Requests (K-07): an amber band under the header, only when there are open requests, oldest first: table, Waiter (amber) or Bill (teal), time waiting (red after 3 minutes), the running total on bill requests, and a one-tap **Seen**. It stays on screen while the columns scroll.
- Chat (K-08): the third column switches between **Open tables** and **Chat** (on narrow screens these are separate tabs). One thread per open table with messages, newest activity first, unread badges; Enter sends a reply. A thread is marked read only while it is really on screen (column showing, tab visible, shift started). A table card with unread messages shows "N new messages"; tapping it opens that thread. New orders and In progress stay visible next to the chat at 1280 px.

How it works:

- The page is rendered on the server with the staff session, then kept live in the browser: Supabase Realtime `postgres_changes` on `orders` and `visits` filtered by `restaurant_id` (RLS applies to the staff session) triggers a refetch of `GET /api/counter/state`; it also polls every 10 seconds, refetches when the browser comes back online or the tab becomes visible, and resubscribes by itself after a disconnect. If the session expires, the page goes to `/login`.
- Actions are server actions (`src/app/counter/actions.ts`): counter or owner only, zod-validated, run with the staff client so RLS applies. Every status change is a single UPDATE that only matches the expected current status, so two screens (or a customer cancelling) can never overwrite each other; the loser sees a short message and the screen refreshes. **+5 min** also matches the ready time the screen showed, so a double tap adds five minutes once.
- Close table calls the database function `close_visit(visit_id, cancel_order_ids)` (migration `20261125140100_close_visit_confirmed.sql`), which locks the visit and runs in one transaction. It cancels only the orders passed in (the ones the dialog showed), refuses with the full current list if any other order is unserved, and marks the visit's open requests seen. `place_order()`, `customer_send_message()` and `customer_request_service()` lock the open visit too (`lock_open_visit()`), so anything arriving during a close goes into a new visit; the trigger `require_open_visit` refuses any other write (for example a staff reply) into a closed visit.
- After every action the table's phones get the "refresh" broadcast, so the customer screen changes immediately.
- Seen, reply and mark-read are server actions with the staff client (RLS); they read the switches on every call and reject a feature that was switched off (`disabled`). Seen is a conditional UPDATE (`open` to `seen`), so two screens cannot both "win". A reply to a table that is being closed waits for the close and is then refused; it is never saved into a closed visit.
- Sounds: `public/sounds/new-order.wav` (new order) and `public/sounds/service.wav` (new request or customer message), both generated by `npx tsx scripts/generate-chime.ts`. Each plays once per genuinely new item; items already there when the page loads (or before Start shift), refetches and reconnects never sound again. Sound off silences both.
- Live data: Realtime `postgres_changes` on `orders`, `visits`, `messages` and `service_requests`, plus the 10-second poll. Switch changes in the admin panel reach the counter with the next poll.

## Insights (`/admin/insights`, owner only)

Past sales for marketing and business decisions (SRS A-06). Table numbers are not shown.

Try it:

1. `npm run seed:history` (about 90 days of sample bills; the page then shows "Includes sample data").
2. Log in as `owner@demo.test` and open **Insights**. Tap Today, Yesterday, This week, This month or Custom range; the chosen dates are written out above the numbers.
3. Change the chart to Week or Month, open "See the numbers" under a chart, search a bill (`B-12`) or order (`O-40`), filter by status or item, sort by amount, open a bill.
4. **Download for Excel** saves the filtered bills (all pages), one row per order item.
5. `npm run seed:history -- --remove` takes the sample data out again. Real orders are never touched.

What the numbers mean:

- **Sales** = served orders only, at the price on the order (`order_items` snapshots). Cancelled and rejected orders are shown under the cards with their value; orders not served yet are not counted.
- **Bills** = visits with at least one served order. **Average bill** = sales / bills. Each card is compared with the previous period of the same length (This week: the same weekdays last week).
- **Business day**: in the restaurant's time zone (Settings, default Asia/Karachi), starting at the business-day hour (default 5 am). An order at 1 am counts on the day before. A bill and all its orders count on the date of its first order, so bill totals always add up to sales. The hour chart uses each order's own time.

How it works:

- Every number is computed in the database by the `insights_*` functions (migrations `20261127120000_insights.sql` and `20261127130000_insights_report_speed.sql`). Each returns one jsonb value, so the 1000-row API limit never cuts a result. They run with the owner's session (RLS applies) and refuse counter staff, anon and a restaurant that switched Insights off.
- Every filter lives in the URL; the page is rendered on the server. Charts are plain HTML/CSS bars (no chart library): hover or focus a bar for its value.
- Bills and orders get a reference number (`B-…`, `O-…`) from a database trigger, unique per restaurant and safe when orders arrive at the same moment. Orders that existed before were numbered in time order.
- The CSV is UTF-8 with a BOM and CRLF line ends, so Excel opens it with the right characters. Text that Excel would run as a formula gets a leading apostrophe.
- Sample rows have `is_sample = true` and are closed and served/cancelled already, so they never appear on the counter or play a sound.

## Database and security

- Migrations live in `supabase/migrations/` (schema, security, realtime and storage). Never edit an applied migration; add a new file.
- Every business table has `restaurant_id`. Child rows use composite foreign keys `(parent_id, restaurant_id)`, so a row can never point at another restaurant's data.
- Row Level Security is on for every table. `current_restaurant_id()` and `current_staff_role()` look up the logged-in user in `staff`. Staff only see their own restaurant; menu, categories, tables and settings are owner-only writes.
- Privileges are granted explicitly: `anon` has no access to any table (customers go through server routes with the service role), `authenticated` gets only what its policies need.
- Storage bucket `menu-images` is public-read; only an owner can write, inside the folder named after their `restaurant_id`.
- Database functions have explicit grants: `place_order`, `customer_send_message`, `customer_request_service` for the service role only; `close_visit` for staff (RLS applies inside); `lock_open_visit` is internal and callable by no client role. `anon` can execute none of them.
- `insights_*` functions are for `authenticated` only and check for the owner role inside; `reference_counters` (used by the numbering trigger) has no client privileges at all.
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
src/app/api/t/[token]/      Customer API: menu, orders, cancel, messages, requests (service role, token-scoped)
src/brands/                 One folder per restaurant brand (logo, colour, fonts) + neutral default; index.ts picks by slug
src/components/customer/    Customer UI: menu, orders, cart and bill sheets, service dock, notice, chat, cart/orders/service hooks
src/lib/customer/           Server data access for customer routes (server.ts, service.ts) + response types
src/lib/order-status.ts     Derived order status and countdown (+ order-status.test.ts)
src/app/login/              Staff login
src/app/counter/            Counter dashboard page + server actions
src/app/api/counter/state/  Counter state route (staff session, polled)
src/components/counter/     Counter UI: tickets, table cards, requests strip, chat inbox, header, live-data and shift hooks
src/lib/counter/            Counter operations (conditional updates, close_visit) + shared types
src/lib/counter-board.ts    Sorting, overdue, countdown, totals, new-order detection (+ tests)
src/lib/service-board.ts    Chat and request logic: message rules, threads, unread, sound detection (+ tests)
src/app/admin/              Admin panel (menu, tables, tables/print, settings, insights + insights/export) + server actions
src/components/admin/       Admin shell, QR code, image field, confirm dialog; insights/ (filters, cards, charts, bills)
src/app/api/health/         Health check route
src/components/ui/          shadcn/ui components
src/proxy.ts                Session refresh + role-based routing for /login, /counter, /admin
src/lib/auth.ts             getStaffSession / requireStaff (server only)
src/lib/settings.ts         Feature-switch schema + parseSettings (zod)
src/lib/brand-theme.ts      Readable colours derived from a brand colour (+ brand-theme.test.ts)
src/lib/insights.ts         Business dates, ranges, URL filters, references, bill totals (+ insights.test.ts)
src/lib/insights-data.ts    Calls the insights_* database functions (server only)
src/lib/csv.ts              Excel-safe CSV
src/lib/tokens.ts           QR token generator
src/lib/database.types.ts   Generated by npm run db:types (do not edit)
src/lib/env.ts              Environment variable validation (zod)
src/lib/supabase/           client.ts (browser), server.ts (staff), admin.ts (service role)
supabase/migrations/        SQL migrations
scripts/                    db.ts, seed.ts, seed-history.ts, verify-rls.ts, verify-insights.ts, race-test.ts, generate-chime.ts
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
| **5B. Insights** | A-06, settings `timezone`, `business_day_start_hour`, `insights_enabled`, reference numbers, `npm run seed:history` | Owner sees correct sales by business day, bills and items; numbers match an independent calculation; CSV opens in Excel |
| **6. Demo polish** | Branding pass, empty/error states, PWA manifest, demo data, short demo script in README | A 5-minute pitch demo runs without a hitch |
