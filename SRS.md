# SRS — QR Table-Ordering System for Restaurants

**Version:** 0.6 (prototype) · **Date:** 2026-11-28 · **Status:** Locked decisions unless the Changelog (section 17) says otherwise.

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
5. **Order reaches the chef verbally.** The counter person tells the chef. No kitchen screen or kitchen printer in the prototype. (A kitchen screen is a possible future switch.) The customer's bill can be printed at the counter on an 80 mm receipt printer (K-11).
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
| Bill printing (K-11) | Browser print from a small print window (`/counter/print`) to an 80 mm thermal receipt printer; page size set to the receipt's own height; bill number as a Code 128 barcode (`src/lib/code128.ts`) and the digital-bill link as a QR code (`qrcode`) | The counter keeps running (alarms, updates) while the print dialog is open. No printer driver code, no PDF library. |
| Validation | **zod** | All API input and the settings object. |
| Charts (Insights) | Plain HTML/CSS bars, no chart library | Three simple bar charts do not justify a dependency. |
| Cart | React state + `localStorage` keyed by `qr_token` | No server cart. |
| Sound alerts | Four short sounds in `/public/sounds`, generated by a script (nothing downloaded), played with the Web Audio API after the "Start shift" tap; timers on a Web Worker so alarms keep time in a background tab | Browsers block sound until a user tap. Alarm rules in section 9.4. |
| Keep screen awake | **Screen Wake Lock API** on the counter dashboard | |
| Installable app | `manifest.webmanifest` + icons (PWA install only, no offline caching) | |
| Hosting | **Vercel** (app) + Supabase (DB) | Server functions run in the region nearest the database (`vercel.json`: `hnd1` for Supabase `ap-northeast-1`). |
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
| `address`, `phone` | `""` | Printed on the receipt and shown on the digital bill when filled. |
| `links` | all off, empty | `google_review`, `instagram`, `tiktok`, `facebook`, `website`, each `{ url, enabled }`. A button shows on the digital bill only when its switch is on **and** its link is a full `http(s)://` address. |

Rules: if a switch is off, the UI element is **not rendered** and the matching API route **rejects** the request.

## 7. Data model

All ids are `uuid` (default `gen_random_uuid()`), all rows have `created_at timestamptz default now()`. Money is `numeric(10,2)`. Every table below has `restaurant_id` unless noted.

- **restaurants**: `id`, `name`, `slug` (unique, also selects the brand folder), `logo_url` and `primary_color` (unused since 0.4, see section 5), `currency_symbol`, `settings jsonb`.
- **staff**: `user_id` (→ `auth.users`), `restaurant_id`, `role` (`owner` | `counter`), `display_name`.
- **tables**: `id`, `restaurant_id`, `label` (e.g. "T1"), `qr_token` (unique, random), `is_active`. Unique (`restaurant_id`, `label`).
- **categories**: `id`, `restaurant_id`, `name`, `sort_order`, `is_active`.
- **menu_items**: `id`, `restaurant_id`, `category_id`, `name`, `description`, `price`, `image_url`, `is_available` (false = "Out of stock", hidden from customers), `sort_order`.
- **visits** (one customer group's stay at a table = one **bill**): `id`, `restaurant_id`, `table_id`, `status` (`open` | `closed`), `opened_at`, `closed_at`, `ref_no` (bill number, shown as `B-123`), `is_sample`, `bill_token` (long random key of the digital bill `/b/{token}`, set at the first print, unique), `bill_printed_at` (last print while the table was open). **Only one open visit per table** (partial unique index).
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

### 8.1 The diner's phone when the visit ends

A phone is **part of** a visit when it showed that visit while the table was open (it scanned or ordered during it). The phone remembers that visit and the orders it placed (browser storage per table QR, kept 12 hours; the page also works when storage is blocked). When the table is closed:

| The closed visit had | The phone that was part of it shows |
|---|---|
| a printed bill | the bill stays on screen (or opens, also on a phone that was asleep); closing it shows the thank-you |
| no printed bill, at least one served order | the thank-you straight away |
| nothing served and no printed bill (only a waiter call or chat, or only cancelled orders) | the normal page, fully usable |

- **Thank-you (C-14):** full screen, in the brand: logo, restaurant name, warm thanks for the order and the visit, and one small line "To order again, scan the QR code on your table." Nothing else (no menu, orders, cart, waiter, bill or chat). The cart is emptied.
- Back, refresh and returning to the tab keep the thank-you. **Only a new scan** of the table QR starts normal ordering again, with an empty cart. To tell them apart the page keeps its state in the address: a scan opens `/t/{token}`; the page then shows `/t/{token}?visit=on` while in use and `?visit=done` once the visit ended (the server renders the thank-you for `done`). A web page cannot close the browser tab, and it does not try.
- A new group, or a phone that was not part of the visit, never sees the thank-you or the old bill. If this phone's own order already went into a newer visit (for example placed while the table was being closed), the phone shows that visit instead.
- The rules are one pure, unit-tested function (`src/lib/diner-visit.ts`); the server only says how a visit of this table ended (`GET /api/t/{token}/bill?visit={id}`: closed, printed bill, any served order).

## 9. Order flow and automatic status logic

### 9.1 Stored statuses
`pending` → `accepted` → `served`. Side exits: `rejected` (counter refuses a pending order) and `cancelled`.

### 9.2 Counter actions (the whole job)
1. **Accept** a `pending` order and pick the wait time (preset or custom minutes). Sets `accepted_at = now`, `ready_at = now + minutes`.
2. **Add time** (optional): **+2**, **+5**, **+10** or **Other** (whole minutes, 1 to 240). New `ready_at` = the later of now and the current `ready_at`, plus the minutes, using server time; so time added to a late order counts from now. Applied only if `ready_at` is still what the screen showed, so a double tap or a second screen adds it once.
3. **Served**: sets `served_at`.
4. **Close table** after payment, or **Print bill** and answer "Close this table?" (K-11).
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

If time is added, `p` is recomputed from the new `ready_at`. Moving back a stage is acceptable.

### 9.4 Counter highlights and alarms
- Order is **overdue** (late) when `now > ready_at` while `accepted`. The card turns red. In progress is ordered by `ready_at`, so late orders are always at the top.
- Alarms follow the current state, not one-time events, and each repeats every few seconds while its cause exists:
  - **New order**: while any order is `pending`. Stops on Accept or Reject.
  - **Late order**: while any `accepted` order is overdue. Stops on Served, Cancel or added time.
  - **Service** (one sound for waiter and bill): while any request is unseen. Stops on Seen.
  - **Chat**: one soft sound per new customer message, never repeated.
- Anything unresolved rings at Start shift, after a reload and after reconnecting; anything resolved on another screen, cancelled by the customer or closed with the table stops. An alarm stops the moment its button is tapped and comes back if the action fails.
- The three alarms differ in pitch and rhythm. When several are active they take turns, one sound at a time, so none hides another; a newly active alarm is heard next. They keep ringing in a background tab or minimised window.
- The card causing an alarm is highlighted in its alarm colour: blue (new), red (late), saffron (waiter/bill). The restaurant's brand colour is never used for these states.
- Sound can be muted on the counter; while muted, a warning that cannot be missed says what is waiting. If the browser blocks sound, the screen says so with a button to turn it on.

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
- **C-13** Digital bill: once the counter prints the bill, the table's phones show it (it opens by itself once per print, never over the cart, chat or bill request), and the receipt's QR code opens it at `/b/{bill_token}` (read-only, never indexed). Restaurant, bill and table number, date and time, items, total, payment note, address and phone, a polite Google review request ("Enjoyed your meal? Please review us on Google. It means a lot to us.") with a button, and one compact row of social buttons; each only when filled and switched on, and the bill looks complete with all, some or none. **The total, the review request and button and every social button stay in view without scrolling** on phones from 360×640 up and on a laptop window, however long the bill: only the item list scrolls. A short bill fits a 390×844 phone with no scrolling at all.
- **C-14** After the visit: the bill, thank-you and new-scan rules of section 8.1.

### Counter dashboard (`/counter`) — laptop, staff login
- **K-01** Login; role must be `counter` or `owner`.
- **K-02** "Start shift" full-screen button on load: turns on the alarms (unlocks sound), requests Wake Lock, and shows what is already waiting. One screen for one busy person: header with counts of what needs attention now (new, late, requests, messages) that jump to their list; New orders, In progress, Requests and Open tables / Chat side by side on a laptop (1366×768 and up), as tabs on a tablet. Each card has one obvious main button. A list never moves an item under the pointer while it is in use. Buttons react at once (the tap is shown before the server answers). Installable as an app (start page `/counter`, name and icon from the brand), no offline caching.
- **K-03** Live **New orders** list, oldest first, with the new-order alarm (9.4). Each card: table label, items, quantities, note, time waiting. Buttons: **Accept**, **Reject** (asks first).
- **K-04** Accept turns the buttons into the preset times (from `wait_time_presets`, one tap accepts) and **Other** (whole minutes, 1 to 240).
- **K-05** **In progress** list, ordered by ready time, with live countdown, **Served**, **+ Time** (+2, +5, +10, Other; 9.2), **Cancel** (asks first). Late = red, with the late alarm.
- **K-06** **Open tables**: every table with an open visit shows running total, what its orders are doing, and **Close** (with the confirmation from section 8). A table with no orders says why it is open ("Waiter called", "Bill requested", a message) instead of a zero total.
- **K-07** **Requests**: waiter/bill requests with table label, time waiting, the running total on bill requests, the service alarm, **Seen** button.
- **K-08** **Chat inbox**: per-table threads, unread badges, reply box. A new customer message plays one soft sound, different from the alarms.
- **K-09** Warning bars: offline or reconnecting (auto-reconnect and refetch on return), sound off (with what is waiting), sound blocked by the browser (with a button to turn it on). Empty, loading and error states say what to do.
- **K-10** Everything updates without page refresh.
- **K-11** **Print bill** on an open table or a bill request prints one 80 mm receipt: logo, name, address and phone (if set), bill and table number, date and time (restaurant time zone), items, total, a QR code to the digital bill and the bill number as a barcode. Nothing is cut off and there is no blank extra page, however long the bill. If an order is not served yet, a warning lists it first. A double tap or a second screen prints once. After printing: "Close this table?" **Yes** closes only if the table still has exactly the orders on the paper (the bill's unserved orders become served, so sales match the paper); a new, cancelled or rejected order since makes it refuse and say what changed; a table already closed on another screen says so. **No** changes nothing. Printing never closes a table by itself.
- **K-12** **Find bill**: type the number (`B-123` or `123`) or scan the receipt barcode anywhere on the counter screen to see any bill of this restaurant (open or closed) and print it again. A wrong number says so.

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
| `/t/[token]` | Customer app (views: Menu, Your orders; chat opens from a floating button; thank-you after the visit, 8.1). `?visit=on` / `?visit=done` are set by the page itself |
| `/b/[billToken]` | Digital bill from the receipt QR (C-13), read-only |
| `/counter/print` | The counter's print window for one receipt (K-11) |
| `/login` | Staff login |
| `/counter` | Counter dashboard |
| `/admin`, `/admin/menu`, `/admin/tables`, `/admin/tables/print`, `/admin/settings` | Admin panel |
| `/admin/insights`, `/admin/insights/export` | Insights page and its CSV download (owner only, A-06) |
| `/api/t/[token]/...` | Customer API (menu, orders, cancel, messages, requests, `bill?visit=` how the phone's visit ended). Server-only, token-validated. |
| `/api/b/[billToken]` | One digital bill as JSON, for the bill on the ordering page |

## 12. Non-functional requirements (prototype level)

- Mobile-first customer UI: works at 360 px width. Counter UI optimized for laptop (≥ 1280 px) and usable on tablet.
- Fast: menu appears in < 2 s on a normal mobile connection. Optimize images (Next `Image`, reasonable sizes).
- Looks polished: consistent spacing, clear typography, strong visual hierarchy. This is for sales demos.
- Accessible basics: readable contrast, labeled buttons, 44 px targets.
- Code quality: strict TypeScript, no `any` unless justified, small components, `npm run lint`, `npm run typecheck` (`tsc --noEmit`) and `npm run build` must pass before a session ends.
- Secrets in `.env.local` (never committed). Provide `.env.example`. Service-role key is server-only.

## 13. Out of scope for the prototype

Online payments · tax / service charge · multiple languages · kitchen screen / kitchen printer · reports and analytics beyond the Insights page (A-06), such as profit or cost tracking, customer identity, emailed or scheduled reports and AI summaries · Super Admin UI · staff management UI · rate limiting and abuse protection · load testing · custom domains · native apps · AI features · item variants/modifiers · discounts · reservations.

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
| **6. Demo polish** | Counter redesign (K-02 … K-09), repeating alarms (9.4), add time +2 / +5 / +10 / Other (9.2), faster counter buttons, installable counter app (manifest + brand icons), empty/error states, `DEMO.md` pitch script and checklist | A 5-minute pitch demo runs without a hitch; the counter stays clear with 15 new orders, 20 in progress, 8 requests and 15 open tables |
| **7. Bills** | K-11, K-12, C-13, C-14 and section 8.1; settings `address`, `phone`, `links` | An 80 mm receipt prints short and long bills whole; its QR and barcode read back the right link and number; the diner sees the bill, then the thank-you, and only a new scan orders again; Insights sales match the printed total |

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
- **0.5 (2026-11-27):** Approved counter redesign and demo polish (phase 6). Section 4: sounds generated by a script and played with Web Audio; server region next to the database. Section 9.2: **+5 min** replaced by **+2 / +5 / +10 / Other** (1 to 240 minutes), counted from the later of now and the current ready time, server time, once per tap. Section 9.4: repeating alarms that follow the state (new order, late order, service; one-off chat sound), turn-taking, card highlights in fixed alarm colours never taken from the brand, muted and blocked-sound warnings. K-02 to K-09 rewritten for the new layout, stable lists, instant button feedback, installable app and warning bars. Phase 6 deliverables updated; the pitch script lives in `DEMO.md`.
- **0.6 (2026-11-28):** Owner-requested bills (phase 7). Locked decision 5 and section 13: only a *kitchen* printer stays out of scope; the customer bill prints on an 80 mm receipt printer. Section 4: bill printing. Section 6: `address`, `phone`, `links` (Google review and social buttons, each shown only when filled and switched on). Section 7: `visits.bill_token`, `visits.bill_printed_at`. New section 8.1: what the diner's phone shows when the visit ends (bill, then a full-screen thank-you; only a new scan orders again; a usable page when nothing was served or billed; never for a new group). Fixes a stuck page: after Close table the phone fell back to an empty "No orders yet", and where the browser blocks storage a printed bill could not be closed at all. New requirements K-11 (print bill, close after printing), K-12 (find bill), C-13 (digital bill: total, review request and social buttons always in view, only items scroll), C-14 (after the visit). Section 11: `/b/[billToken]`, `/counter/print`, `/api/b/[billToken]`, `/api/t/[token]/bill`.
