# SRS — QR Table-Ordering System for Restaurants

**Version:** 0.4 (prototype) · **Date:** 2026-11-27 · **Status:** Locked decisions unless the Changelog (section 17) says otherwise.

> **Read this first, every session.** This file is the single source of truth. Every build session must read it fully before writing code. If the request in a prompt conflicts with this file, stop and ask the user. If a decision changes, update this file and add a line to the Changelog.

---

## 1. Purpose and scope

A web system for restaurants where each table has a unique QR code. Customers scan, see the menu, order, and track the order. Restaurant staff manage orders from a counter laptop.

**This is a PROTOTYPE to pitch to restaurants. It is not a production system yet.**

- **Goal now:** everything works end to end: QR, customer UI, counter UI, admin panel. It should look clean and professional for demos.
- **Not now:** security hardening, load testing, production monitoring, onboarding flows for many clients. Do not spend time on these. Do not over-engineer.
- **But do now (cheap now, expensive later):** the multi-restaurant structure (section 5). Every record is tagged with its restaurant. Features sit behind switches.
- **Later:** after a restaurant signs, we harden security, pilot, and add requested features.

## 2. Users and roles

| Role | Who | Access |
|---|---|---|
| **Customer** | Diner at a table | No login, no account, no personal data. Identified only by the table's QR token. |
| **Counter** | Staff at the laptop | Counter dashboard only. |
| **Owner** | Restaurant manager | Admin panel (including Insights, A-06) + counter dashboard. |
| **Super Admin** | The builder (us) | Cross-restaurant. **Deferred**: create restaurants with a seed script for now, no UI. |

## 3. Locked decisions (summary)

1. **One QR per table, each unique.** QR contains `{APP_URL}/t/{qr_token}`. `qr_token` is a random, unguessable string (12+ URL-safe chars). Never use `/table/2`.
2. **Customer never logs in or fills a form.** Scan → menu → add to cart → (optional note) → Place Order.
3. **One shared codebase and one shared database for all restaurants.** Rows are tagged with `restaurant_id`. No code edits per restaurant, only settings, with one exception: each restaurant's **brand** (logo, colours, fonts) is set by us in code, in one folder per restaurant (section 5).
4. **Feature switches** per restaurant (section 6).
5. **Order reaches the chef verbally.** The counter person tells the chef. No kitchen screen or printer in the prototype. (A kitchen screen is a possible future switch.)
6. **No online payment. No tax.** Bill = sum of menu prices. The waiter brings the bill and the customer pays at the table or at the counter (restaurant preference, display only).
7. **English only.**
8. **Counter does only 3 taps per order flow:** Accept + set time → Served → Close table. Customer-facing status text changes **automatically from the countdown** (section 9). No "Preparing" button.
9. **Wait time** is chosen by the counter per order: presets (default 15 / 20 / 30 / 45) or custom minutes.
10. **Live chat is human-to-human.** No chatbot.
11. **Order note:** one optional "Any special request?" box in the cart. Not per menu item.
12. **Cancel:** counter/owner can cancel or reject any not-yet-served order. Customer can cancel only if the restaurant enables the switch `customer_can_cancel_order`.
13. **Web app, not a native app.** The counter runs it as an installable PWA.

## 4. Technology (what is used for what)

| Part | Technology | Notes |
|---|---|---|
| Frontend + backend (one codebase) | **Next.js (App Router) + TypeScript (strict)** | Customer, counter and admin all live in one app. |
| Styling / UI | **Tailwind CSS** + **shadcn/ui** components + **lucide-react** icons | Mobile-first. Min tap target 44px. |
| Database | **Supabase (PostgreSQL)**, hosted free plan for the prototype | Migrations are SQL files in `supabase/migrations/`. |
| Staff login | **Supabase Auth** (email + password) via `@supabase/ssr` | Customers do not use Auth. |
| Multi-restaurant isolation | **PostgreSQL Row Level Security (RLS)** for staff access | See section 7. |
| Live updates (counter) | **Supabase Realtime** (`postgres_changes`, filtered by `restaurant_id`) | Counter sees new orders, messages, requests instantly. |
| Live updates (customer) | **Supabase Realtime Broadcast** on channel `table:{qr_token}` used only as a "refetch now" signal, **plus polling every 5 s as fallback** | Customer reads data through our server routes, not directly from the DB. |
| Customer data access | **Next.js Route Handlers** using the Supabase **service-role key (server only)**, validated by `qr_token` | Customers never touch the database directly. The service-role key must never reach the browser. |
| Photo storage | **Supabase Storage**, public-read bucket `menu-images`, folder per restaurant | |
| QR generation | **`qrcode`** npm package | Generated in the admin panel. |
| QR printing | Printable HTML page + browser print (`window.print()`), print CSS | No PDF library needed. |
| Validation | **zod** | All API input and the settings object. |
| Charts (Insights) | Plain HTML/CSS bars, no chart library | Three simple bar charts do not justify a dependency. |
| Cart | React state + `localStorage` keyed by `qr_token` | No server cart. |
| Sound alerts | Short bundled audio file in `/public/sounds`, played via `HTMLAudioElement` after the "Start shift" tap | Browsers block sound until a user tap. |
| Keep screen awake | **Screen Wake Lock API** on the counter dashboard | |
| Installable app | `manifest.webmanifest` + icons (PWA install only, no offline caching) | |
| Hosting (when needed) | **Vercel** (app) + Supabase (DB) | Local dev is enough for now. |
| Package manager | **npm** | |
| Dates and time | Always store UTC (`timestamptz`). Use **server time** for countdowns (see 9.3). | |

**Avoid** extra libraries unless needed. No state-management library, no ORM (use `@supabase/supabase-js` directly), no chatbot or AI in v1.

## 5. Multi-restaurant (multi-tenant) design

- Single database. **Every business table has `restaurant_id`** (NOT NULL, indexed).
- A table QR token resolves to exactly one restaurant + one table.
- Staff belong to exactly one restaurant (via the `staff` table). RLS limits staff to their own restaurant's rows.
- Per-restaurant data the owner edits: `name`, `currency_symbol` (Settings). Never hardcode a restaurant name or currency.
- Per-restaurant **brand** (logo, primary colour, fonts) is set by us, not the owner: one folder per restaurant in `src/brands/<slug>/`, selected by the restaurant's `slug`, listed in `src/brands/index.ts`. A restaurant without a folder gets the neutral default brand (`src/brands/default`). Components read the brand from there and contain no restaurant-specific values. Text colours on and around the brand colour are derived automatically so any colour stays readable (WCAG 4.5:1, `src/lib/brand-theme.ts`). Customer pages, counter, admin and the printable QR sheet use it. The columns `logo_url` and `primary_color` stay in the database but are no longer used.
- Customer screens are separate components (menu, orders, cart, bill, chat, dock) so a restaurant-specific screen can be added later; there is no override system yet.
- A new restaurant = new rows (restaurant, settings, owner account), no code changes. For the prototype, a **seed script** creates the demo restaurant.

## 6. Feature switches (per restaurant)

Stored as one `settings` JSONB column on `restaurants`, parsed with a zod schema that supplies defaults. **Adding a new switch needs no database migration.**

| Key | Default | Meaning |
|---|---|---|
| `chat_enabled` | true | Customer ↔ counter chat. |
| `call_waiter_enabled` | true | "Call Waiter" button. |
| `request_bill_enabled` | true | "Request Bill" button. |
| `customer_can_cancel_order` | false | Customer may cancel their own order while it is `pending`. |
| `order_notes_enabled` | true | The "special request" box in the cart. |
| `wait_time_presets` | `[15,20,30,45]` | Minutes shown as quick buttons at the counter. Custom entry is always allowed. |
| `overdue_grace_minutes` | 5 | After `ready_at` passes by this much, the customer sees the delay message. |
| `payment_note` | `"Pay at your table"` | Text shown to customers (display only). |
| `kitchen_screen_enabled` | false | **Reserved. Not built in the prototype.** |
| `insights_enabled` | true | Owner's Insights page (A-06). Off: no menu link, the page says it is off, the database functions refuse. |
| `timezone` | `"Asia/Karachi"` | IANA time zone for business dates and times on the Insights page. Never the server's or browser's zone. |
| `business_day_start_hour` | 5 | Hour (0-23) the business day starts. An order before it counts on the previous date. |

Rules: if a switch is off, the UI element is **not rendered** and the matching API route **rejects** the request.

## 7. Data model

All ids are `uuid` (default `gen_random_uuid()`), all rows have `created_at timestamptz default now()`. Money is `numeric(10,2)`. Every table below has `restaurant_id` unless noted.

- **restaurants**: `id`, `name`, `slug` (unique, also selects the brand folder), `logo_url` and `primary_color` (unused since 0.4, see section 5), `currency_symbol`, `settings jsonb`.
- **staff**: `user_id` (→ `auth.users`), `restaurant_id`, `role` (`owner` | `counter`), `display_name`.
- **tables**: `id`, `restaurant_id`, `label` (e.g. "T1"), `qr_token` (unique, random), `is_active`. Unique (`restaurant_id`, `label`).
- **categories**: `id`, `restaurant_id`, `name`, `sort_order`, `is_active`.
- **menu_items**: `id`, `restaurant_id`, `category_id`, `name`, `description`, `price`, `image_url`, `is_available` (false = "Out of stock", hidden from customers), `sort_order`.
- **visits** (one customer group's stay at a table = one **bill**): `id`, `restaurant_id`, `table_id`, `status` (`open` | `closed`), `opened_at`, `closed_at`, `ref_no` (bill number, shown as `B-123`), `is_sample`. **Only one open visit per table** (partial unique index).
- **orders**: `id`, `restaurant_id`, `visit_id`, `table_id`, `status` (`pending` | `accepted` | `served` | `rejected` | `cancelled`), `note` (≤ 300 chars), `total`, `accepted_at`, `ready_at`, `served_at`, `cancelled_by` (`customer` | `staff` | null), `ref_no` (order number, shown as `O-456`), `is_sample`.
- **order_items**: `id`, `restaurant_id`, `order_id`, `menu_item_id`, `name_snapshot`, `price_snapshot`, `quantity`. Snapshots keep old orders correct if the menu changes later.
- **messages**: `id`, `restaurant_id`, `visit_id`, `sender` (`customer` | `staff`), `body` (≤ 500 chars), `read_by_staff_at`, `read_by_customer_at`.
- **service_requests**: `id`, `restaurant_id`, `visit_id`, `table_id`, `type` (`waiter` | `bill`), `status` (`open` | `seen`), `seen_at`.
- **reference_counters**: `restaurant_id`, `kind` (`order` | `bill`), `last_value`. Used only by the trigger that numbers orders and bills; no client role can read it.

**Reference numbers:** `ref_no` on orders and visits is assigned by a database trigger, unique per restaurant (`unique (restaurant_id, ref_no)`), counting up from 1 per restaurant and kind. Orders placed at the same moment queue on the restaurant's counter row, so each gets its own number. Rows that existed before were numbered in time order. **Sample data:** `is_sample = true` marks rows created by `npm run seed:history` (order lines belong to their order).

**RLS (staff access):** a helper `current_restaurant_id()` looks up the logged-in user's restaurant in `staff`. On every business table: staff can select/insert/update/delete only rows where `restaurant_id = current_restaurant_id()`. Writes to menu, categories, tables and settings require `role = 'owner'`. Customers have **no** direct DB access; they only go through server routes.

## 8. Visit (table session) rules

- A visit is **created lazily**: on the first order, chat message, or waiter/bill request for a table with no open visit. **Browsing the menu does not create a visit** (so a fake scan creates nothing).
- Anyone scanning a table's QR while a visit is open sees that visit's orders and chat (shared by everyone at the table).
- **Bill** = sum of `total` of all non-cancelled, non-rejected orders in the visit.
- **Close table** (counter): sets visit `closed`. Any order still `pending` or `accepted` triggers a confirmation dialog listing those orders; if confirmed, **only the listed orders** become `cancelled` (by staff). If another unserved order arrived while the dialog was open, the close is refused and the dialog shows the updated list to confirm again. Closing also marks the visit's open waiter/bill requests as `seen`. Nothing is added to a visit that is being closed or is closed: a late order, message or request starts a new visit. After close, the same QR shows a fresh state with no old orders, chat or requests.

## 9. Order flow and automatic status logic

### 9.1 Stored statuses
`pending` → `accepted` → `served`. Side exits: `rejected` (counter refuses a pending order) and `cancelled`.

### 9.2 Counter actions (the whole job)
1. **Accept** a `pending` order and pick the wait time (preset or custom minutes). Sets `accepted_at = now`, `ready_at = now + minutes`.
2. **+5 min** (optional, one tap): `ready_at += 5 min`.
3. **Served**: sets `served_at`.
4. **Close table** after payment.
5. **Reject** / **Cancel** when needed.

### 9.3 Customer-facing text is DERIVED, not stored
Computed on the client from `accepted_at`, `ready_at`, and server time. The API returns `server_now`; the client computes `offset = server_now - Date.now()` once and uses it, so a wrong phone clock does not break the countdown.

Let `total = ready_at - accepted_at`, `elapsed = now - accepted_at`, `p = elapsed / total`.

| Condition | Customer sees |
|---|---|
| status `pending` | "Order received ✅ Waiting for confirmation" |
| `accepted`, `p < 0.7` | "Your food is being prepared 👨‍🍳" + countdown "Ready in ~N min" |
| `accepted`, `0.7 ≤ p < 1` | "Almost ready…" + countdown |
| `accepted`, `p ≥ 1` and overdue < grace | "Just a moment — your food is on its way" |
| `accepted`, overdue ≥ `overdue_grace_minutes` | "Sorry for the delay — we're on it" |
| `served` | "Enjoy your meal 🍽️" |
| `rejected` | "Sorry, we couldn't take this order. Please ask the staff." |
| `cancelled` | "This order was cancelled." |

If `+5 min` is applied, `p` is recomputed from the new `ready_at`. Moving back a stage is acceptable.

### 9.4 Counter highlights
- Order is **overdue** when `now > ready_at` while `accepted`. The card turns red and sorts to the top.
- New `pending` orders are visually prominent and play a sound.

## 10. Functional requirements

IDs are for traceability in prompts and tests.

### Customer app (`/t/[token]`) — mobile only, no login
- **C-01** Resolve token → restaurant + table. Invalid or inactive token → friendly "This QR code isn't valid. Please ask the staff."
- **C-02** Show restaurant branding and "Table {label}".
- **C-03** Menu by category (sticky category bar), item name / description / price / photo. Items with `is_available = false` are hidden.
- **C-04** Add / remove / change quantity. Cart persists in `localStorage` for that token.
- **C-05** Cart view with line totals and grand total. Optional "Any special request?" box (if `order_notes_enabled`).
- **C-06** **Place Order** is one tap. Server validates items and prices **from the database, never from the client**. Empty cart blocked.
- **C-07** After ordering, show the "Your orders" view with each order's derived status + countdown (section 9.3). Live updates.
- **C-08** "Order more" is always available. Each order is separate with its own timer.
- **C-09** Cancel button on a `pending` order if `customer_can_cancel_order`.
- **C-10** Chat (if `chat_enabled`): a floating chat button at the bottom left with an unread badge opens a full-screen chat; closing it (or the phone's Back button) returns the diner to where they were. The button never covers Add buttons, the cart bar, totals or the waiter and bill actions. Send/receive messages with the counter.
- **C-11** "Call waiter" and "Request bill" (each if enabled): two large labelled buttons in a bar at the bottom of the menu and orders views. Call waiter is one tap; Request bill first shows a sheet with the running total and `payment_note` and a Confirm button, and if there is nothing to pay yet it says so and sends nothing. After a request, a prominent confirmation ("A waiter is on the way" / "Your bill is on the way") disappears by itself after about 5 seconds; the button then shows "Waiter coming" / "Bill coming" until the counter marks it seen. Nothing stays on screen covering the menu, cart or orders. Duplicate open requests are prevented.
- **C-12** Show running bill total for the visit in the "Your orders" view, plus `payment_note`.

### Counter dashboard (`/counter`) — laptop, staff login
- **K-01** Login; role must be `counter` or `owner`.
- **K-02** "Start shift" full-screen button on load: enables sound, requests Wake Lock.
- **K-03** Live **New orders** list with sound. Each card: table label, items, quantities, note, time since placed. Buttons: **Accept**, **Reject**.
- **K-04** Accept opens preset buttons (from `wait_time_presets`) and a custom-minutes field.
- **K-05** **In progress** list with live countdown, `+5 min`, **Served**, **Cancel**. Overdue = red.
- **K-06** **Tables** view: every table with an open visit shows running total, number of orders, and **Close table** (with the confirmation from section 8).
- **K-07** **Requests** strip: waiter/bill requests with table label, sound, **Seen** button.
- **K-08** **Chat inbox**: per-table threads, unread badges, reply box. A new customer message plays a short sound, different from the new-order chime.
- **K-09** Offline banner when the connection drops. Auto-reconnect and refetch on return.
- **K-10** Everything updates without page refresh.

### Admin panel (`/admin`) — owner only
- **A-01** Categories: add / edit / reorder / hide.
- **A-02** Menu items: add / edit / delete, price, description, photo upload, **Out of stock** toggle.
- **A-03** Tables: add tables (label), see QR, **regenerate token** (invalidates the old QR), activate/deactivate.
- **A-04** **Print QR sheet**: printable page, one card per table with restaurant name, "Table T1", QR, "Scan to order".
- **A-05** Settings page: all switches from section 6, restaurant name and currency symbol. Logo and colours are not owner settings (section 5).
- **A-06** **Insights** (`/admin/insights`, owner only, switch `insights_enabled`): past sales for marketing and business decisions, in plain words. No table numbers.
  - Definitions. **Bill** = all orders of one visit. **Order** = one Place Order. **Sales** = served orders only, from `order_items` price snapshots; cancelled and rejected orders are shown separately (count and value); pending and accepted orders are not counted yet. **Business date** = local date in `timezone`, minus `business_day_start_hour` (with 5, an order at 00:30 or 04:59 counts on the previous date). A bill and all its orders count on the business date of the bill's **first** order, so bill totals and sales totals always match. Hour charts use each order's own local time.
  - Date filters: Today, Yesterday, This week (from Monday), This month, Custom range (up to 5 years, not in the future). The selected dates are always shown in words.
  - Summary: total sales, bills (with at least one served order), orders (served), average bill (sales / bills), each compared with the previous period of the same length (This week: the same weekdays of last week; otherwise the days just before). Cancelled/rejected shown apart.
  - Charts: sales over time (day / week / month), busiest hours (served orders by hour, all days added), busiest days of the week (average sales per weekday; needs a range of 7+ days). One line under each chart explains it; "See the numbers" shows a table.
  - Items: best and slowest sellers by quantity, with sales; slowest includes menu items with no sales.
  - Bills list: bill number, date, day, time (first order), items, total, status (Open / Completed / Cancelled = nothing served). 20 per page, sort by time or amount, search by bill or order number (`B-12`, `O-40` or a plain number), filter by status and item (bills with at least one line of that item). Opening a bill shows each order with number, time, items, quantities, unit prices and totals.
  - Download for Excel (`/admin/insights/export`): CSV of every line of every bill in the filtered list (all pages), one row per order item: bill, order, date, day, time, item, quantity, unit price, line total, order status, bill status. UTF-8 with BOM, CRLF; text starting with `= + - @`, tab or CR gets a leading apostrophe so Excel never runs it as a formula.
  - All totals are computed in the database by `insights_*` functions that return one value each (never cut off by the API row limit). They run with the owner's session (RLS) and refuse anyone who is not an owner, and a restaurant with the switch off. Nothing for `anon`.
  - Sample history for pitches: `npm run seed:history` creates about 90 days of closed sample bills for the demo restaurant (marked `is_sample`, never on the counter, no sounds); running it again adds nothing; `-- --remove` deletes only sample rows. The page shows "Includes sample data" when they are in view.

## 11. Routes

| Route | Purpose |
|---|---|
| `/t/[token]` | Customer app (views: Menu, Your orders; chat opens from a floating button) |
| `/login` | Staff login |
| `/counter` | Counter dashboard |
| `/admin`, `/admin/menu`, `/admin/tables`, `/admin/tables/print`, `/admin/settings` | Admin panel |
| `/admin/insights`, `/admin/insights/export` | Insights page and its CSV download (owner only, A-06) |
| `/api/t/[token]/...` | Customer API (menu, orders, cancel, messages, requests). Server-only, token-validated. |

## 12. Non-functional requirements (prototype level)

- Mobile-first customer UI: works at 360 px width. Counter UI optimized for laptop (≥ 1280 px) and usable on tablet.
- Fast: menu appears in < 2 s on a normal mobile connection. Optimize images (Next `Image`, reasonable sizes).
- Looks polished: consistent spacing, clear typography, strong visual hierarchy. This is for sales demos.
- Accessible basics: readable contrast, labeled buttons, 44 px targets.
- Code quality: strict TypeScript, no `any` unless justified, small components, `npm run lint`, `npm run typecheck` (`tsc --noEmit`) and `npm run build` must pass before a session ends.
- Secrets in `.env.local` (never committed). Provide `.env.example`. Service-role key is server-only.

## 13. Out of scope for the prototype

Online payments · tax / service charge · multiple languages · kitchen screen / printer · reports and analytics beyond the Insights page (A-06), such as profit or cost tracking, customer identity, emailed or scheduled reports and AI summaries · Super Admin UI · staff management UI · rate limiting and abuse protection · load testing · custom domains · native apps · AI features · item variants/modifiers · discounts · reservations.

*(Design must not block these. Keep code modular so they can be added later.)*

## 14. Build phases

Each phase ends with something runnable. Do not start a phase before the previous one works.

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

## 15. Rules for every build session

1. Read this SRS fully. State which phase and requirement IDs you are implementing.
2. Do only what the prompt asks. Do not start later phases or add out-of-scope items.
3. Keep it a prototype: working and clean over perfect. No premature optimization. No hardening work.
4. **Never skip the multi-restaurant rules**: `restaurant_id` on every table, nothing hardcoded per restaurant outside its brand folder (`src/brands/<slug>`), settings read from `restaurants.settings`.
5. Customer routes must validate `qr_token` and read prices from the DB.
6. Prefer simple, standard solutions. Add a dependency only if needed, and say why.
7. Before finishing: run lint, typecheck, and build; actually run the feature and test it; report what works and what does not. Do not claim success without testing.
8. If something in this SRS is unclear or wrong, ask. Do not guess silently.
9. If a decision changes, update this file and add a Changelog line.

## 16. Assumptions (change if wrong)

- Customer cancel is allowed only while the order is `pending` (before the counter accepts).
- Closing a table with unserved orders marks them `cancelled` after a confirmation (only the orders the staff member confirmed; see section 8).
- A table can have only one open visit; everyone at the table shares it.
- Supabase free plan is used for the prototype; it may pause when inactive, so open it before a demo.
- Demo staff accounts are created by the seed script; their credentials go in the README / `.env.example`, not in code.

## 17. Changelog

- **0.1 (2026-11-24):** Initial SRS from planning discussion.
- **0.2 (2026-11-25):** Phase 5 decisions. Section 8: Close table cancels only the orders shown in and confirmed through the dialog (a newer unserved order makes it refuse and show the updated list), marks the visit's open waiter/bill requests as seen, and nothing is ever added to a closing or closed visit. K-08: a new customer message plays a short sound, different from the new-order chime.
- **0.3 (2026-11-27):** Owner-approved Insights page: new requirement A-06 and phase 5B. Section 6: settings `insights_enabled`, `timezone`, `business_day_start_hour`. Section 7: `ref_no` and `is_sample` on visits and orders, table `reference_counters`, reference-number and sample-data rules. Section 11: `/admin/insights` and `/admin/insights/export`. Section 13: reports and analytics stay out of scope except A-06. Section 4: charts are plain HTML/CSS.
- **0.4 (2026-11-27):** Approved branding change and customer redesign. Locked decision 3 and sections 5 and 15: each restaurant's logo, colours and fonts come from a brand folder in code (`src/brands/<slug>`, neutral default otherwise); `logo_url` and `primary_color` are unused (no migration). A-05: logo upload and colour removed from Settings. C-10: floating chat button with unread badge instead of a Chat tab. C-11: large Call waiter / Request bill buttons, bill confirmation sheet, 5-second confirmation, "Waiter coming" / "Bill coming" until seen. Section 11: customer views are Menu and Your orders.
