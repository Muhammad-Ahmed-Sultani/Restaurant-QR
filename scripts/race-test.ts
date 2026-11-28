// Concurrency checks for the counter (Phase 4), chat / requests (Phase 5),
// order reference numbers (Phase 5B) and printed bills (K-11, C-13).
// Needs the dev server running (customer orders, cancels, messages and
// requests go through the real customer API).
//   npm run dev        (in another terminal)
//   npm run test:race
//
// Uses a temporary table in the demo restaurant, real counter and owner
// sessions (RLS applies) and the same operations the counter server actions
// run. Temporarily allows customer cancel and switches chat and requests on;
// the original settings are restored exactly. Every order, message, request,
// visit and the table itself are removed at the end.
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  acceptOrder,
  addTimeToOrder,
  closeVisit,
  loadFeatures,
  sendStaffMessage,
  serveOrder,
} from "@/lib/counter/operations";
import { closeBilled, prepareBill, type BillRestaurant } from "@/lib/counter/bills";
import { parseSettings } from "@/lib/settings";
import { generateQrToken } from "@/lib/tokens";
import { createScriptAdminClient } from "./lib/admin-client";
import { requireEnv } from "./lib/env";

const BASE = process.env.RACE_BASE_URL ?? "http://localhost:3000";
const ROUNDS = 12;
const MIN = 60_000;
const admin = createScriptAdminClient();
const label = `RACE-${randomBytes(2).toString("hex")}`;

let failures = 0;
function record(pass: boolean, name: string, detail = "") {
  if (!pass) failures++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}

async function signIn(email: string) {
  const client = createClient<Database>(requireEnv("NEXT_PUBLIC_SUPABASE_URL"), requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY"), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password: requireEnv("DEMO_STAFF_PASSWORD") });
  if (error) throw new Error(`Sign-in failed for ${email}: ${error.message}`);
  return client;
}

// Management API (SUPABASE_ACCESS_TOKEN): one connection, so a whole
// "begin ... commit" script runs as one transaction we can hold open.
async function sql(query: string) {
  const ref = new URL(requireEnv("NEXT_PUBLIC_SUPABASE_URL")).hostname.split(".")[0];
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${requireEnv("SUPABASE_ACCESS_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(`SQL failed: ${res.status} ${await res.text()}`);
  return res.json() as Promise<Record<string, unknown>[]>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Runs `body` (statements ending in a pg_sleep) as one held-open transaction.
// `ready` resolves once that transaction is actually sleeping, i.e. every lock
// taken before the sleep is held. (A fixed delay is not enough: the
// Management API sometimes needs more than a second to start the query.)
function hold(body: string) {
  const marker = `hold_${randomBytes(6).toString("hex")}`;
  const done = sql(`/* ${marker} */ begin;\n${body}\ncommit;`);
  const ready = (async () => {
    for (let i = 0; i < 100; i++) {
      const rows = await sql(
        `select 1 from pg_stat_activity where query like '%${marker}%' and wait_event = 'PgSleep' and pid <> pg_backend_pid()`,
      );
      if (rows.length > 0) return;
      await sleep(100);
    }
    throw new Error("the holding transaction never reached pg_sleep");
  })();
  return { done, ready };
}
// The customer side goes through HTTP and the Next.js route, so it reaches the
// database later than a direct staff call. A random head start for the faster
// side makes both orders of arrival (and true overlaps) happen.
const jitter = (max: number) => sleep(Math.floor(Math.random() * max));
const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

async function main() {
  const { data: demo } = await admin.from("restaurants").select("id, settings").eq("slug", "demo").single();
  if (!demo) throw new Error('Demo restaurant not found. Run "npm run seed".');
  const health = await fetch(`${BASE}/api/health`).catch(() => null);
  if (!health?.ok) throw new Error(`Dev server not reachable at ${BASE}. Start it with "npm run dev".`);

  const { data: item } = await admin
    .from("menu_items")
    .select("id, categories!inner(is_active)")
    .eq("restaurant_id", demo.id)
    .eq("is_available", true)
    .eq("categories.is_active", true)
    .limit(1)
    .single();
  if (!item) throw new Error("No available menu item in the demo restaurant.");

  const { data: table, error: tableError } = await admin
    .from("tables")
    .insert({ restaurant_id: demo.id, label, qr_token: generateQrToken() })
    .select("id, qr_token")
    .single();
  if (tableError || !table) throw new Error(`Create table: ${tableError?.message}`);
  const originalSettings = demo.settings;

  const counter = await signIn("counter@demo.test");
  const owner = await signIn("owner@demo.test");

  const tableVisitIds = async () =>
    ((await admin.from("visits").select("id").eq("table_id", table.id)).data ?? []).map((v) => v.id);

  const cleanup = async () => {
    await admin.from("restaurants").update({ settings: originalSettings }).eq("id", demo.id);
    const { data: after } = await admin.from("restaurants").select("settings").eq("id", demo.id).single();
    const restored = JSON.stringify(after?.settings) === JSON.stringify(originalSettings);
    const visitIds = await tableVisitIds();
    if (visitIds.length) await admin.from("messages").delete().in("visit_id", visitIds);
    await admin.from("service_requests").delete().eq("table_id", table.id);
    await admin.from("orders").delete().eq("table_id", table.id);
    await admin.from("visits").delete().eq("table_id", table.id);
    await admin.from("tables").delete().eq("id", table.id);
    const { count } = await admin.from("visits").select("id", { count: "exact", head: true }).eq("table_id", table.id);
    const { count: tables } = await admin.from("tables").select("id", { count: "exact", head: true }).eq("id", table.id);
    await counter.auth.signOut({ scope: "local" });
    await owner.auth.signOut({ scope: "local" });
    const clean = count === 0 && tables === 0;
    console.log(
      `\nCleanup: settings restored exactly: ${restored ? "yes" : "NO"}; test table, visits, orders, messages and requests removed: ${clean ? "yes" : "NO"}.`,
    );
    if (!restored || !clean) failures++;
  };

  try {
    await admin
      .from("restaurants")
      .update({
        settings: {
          ...(originalSettings as object),
          customer_can_cancel_order: true,
          chat_enabled: true,
          call_waiter_enabled: true,
          request_bill_enabled: true,
        },
      })
      .eq("id", demo.id);
    const features = await loadFeatures(counter, demo.id);

    const post = (path: string, body?: unknown) =>
      fetch(`${BASE}/api/t/${table.qr_token}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    const placeOrder = async () => {
      const res = await post("/orders", { items: [{ menu_item_id: item.id, quantity: 1 }] });
      const body = (await res.json()) as { order?: { id: string } };
      if (res.status !== 201 || !body.order) throw new Error(`place order HTTP ${res.status}`);
      return body.order.id;
    };
    const customerCancel = (orderId: string) => post(`/orders/${orderId}/cancel`).then((r) => r.status);
    const sendMessage = async (text: string) => {
      const res = await post("/messages", { body: text });
      const body = (await res.json()) as { message?: { id: string } };
      if (res.status !== 201 || !body.message) throw new Error(`send message HTTP ${res.status}`);
      return body.message.id;
    };
    const requestService = async (type: "waiter" | "bill") => {
      const res = await post("/requests", { type });
      const body = (await res.json()) as { request?: { id: string } };
      if ((res.status !== 201 && res.status !== 200) || !body.request) throw new Error(`request HTTP ${res.status}`);
      return { id: body.request.id, status: res.status };
    };
    const orderRow = async (id: string) =>
      (await admin.from("orders").select("status, cancelled_by, ready_at, visit_id").eq("id", id).single()).data!;
    const messageVisit = async (id: string) =>
      (await admin.from("messages").select("visit_id").eq("id", id).single()).data!.visit_id;
    const requestRow = async (id: string) =>
      (await admin.from("service_requests").select("status, visit_id").eq("id", id).single()).data!;
    const visitStatus = async (id: string) => (await admin.from("visits").select("status").eq("id", id).single()).data!.status;
    const openVisit = async () =>
      (await admin.from("visits").select("id").eq("table_id", table.id).eq("status", "open").maybeSingle()).data?.id ?? null;
    // Close whatever is open on the test table, confirming its unserved orders.
    const closeOpenVisit = async () => {
      const visitId = await openVisit();
      if (!visitId) return;
      const { data } = await admin.from("orders").select("id").eq("visit_id", visitId).in("status", ["pending", "accepted"]);
      const result = await closeVisit(counter, visitId, (data ?? []).map((o) => o.id));
      if (!result.ok) throw new Error(`could not clear the test table: ${result.error}`);
    };

    // --- 1. Accept vs simultaneous customer cancel --------------------------------
    console.log(`\n1. Accept vs customer cancel at the same moment (${ROUNDS} rounds)`);
    {
      const tally = { accepted: 0, cancelled: 0, bad: 0 };
      for (let i = 0; i < ROUNDS; i++) {
        const id = await placeOrder();
        const [acc, cancelStatus] = await Promise.all([
          jitter(500).then(() => acceptOrder(counter, id, 15, new Date())),
          customerCancel(id),
        ]);
        const row = await orderRow(id);
        if (acc.ok && cancelStatus === 409 && row.status === "accepted") tally.accepted++;
        else if (!acc.ok && acc.code === "conflict" && cancelStatus === 200 && row.status === "cancelled" && row.cancelled_by === "customer")
          tally.cancelled++;
        else tally.bad++;
      }
      record(tally.bad === 0, "exactly one of accept / cancel wins every round", `accept won ${tally.accepted}, cancel won ${tally.cancelled}, inconsistent ${tally.bad}`);
    }

    // --- 2. Add time: double taps, two screens, late orders --------------------------
    console.log(`
2. Add time (+2 / +5 / +10 / Other) from two screens at once (${ROUNDS} rounds)`);
    {
      let ok = 0;
      const choices = [2, 5, 10, 7];
      for (let i = 0; i < ROUNDS; i++) {
        const minutes = choices[i % choices.length];
        const id = await placeOrder();
        const accepted = await acceptOrder(counter, id, 20, new Date());
        if (!accepted.ok || !accepted.ready_at) throw new Error("accept failed");
        const shown = accepted.ready_at;
        // Same tap twice on one screen + the same tap on a second screen, all at once.
        const results = await Promise.all([
          addTimeToOrder(counter, id, shown, minutes, new Date()),
          addTimeToOrder(counter, id, shown, minutes, new Date()),
          addTimeToOrder(owner, id, shown, minutes, new Date()),
        ]);
        const row = await orderRow(id);
        const added = Date.parse(row.ready_at!) - Date.parse(shown);
        const conflicts = results.filter((r) => !r.ok && r.code === "conflict").length;
        if (results.filter((r) => r.ok).length === 1 && conflicts === 2 && added === minutes * MIN) ok++;
        else console.log(`   round ${i + 1}: ok=${results.map((r) => r.ok)} added=${added / MIN} min`);
        await serveOrder(counter, id, new Date());
      }
      record(ok === ROUNDS, "exactly one tap applies and ready_at moves by exactly the chosen minutes", `${ok}/${ROUNDS} rounds`);

      // A deliberate second tap after the first one (with the new time) adds again.
      const id = await placeOrder();
      const accepted = await acceptOrder(counter, id, 10, new Date());
      const first = await addTimeToOrder(counter, id, accepted.ok ? accepted.ready_at! : "", 5, new Date());
      const second = await addTimeToOrder(counter, id, first.ok ? first.ready_at! : "", 2, new Date());
      let row = await orderRow(id);
      record(
        first.ok && second.ok && accepted.ok && Date.parse(row.ready_at!) - Date.parse(accepted.ready_at!) === 7 * MIN,
        "two separate taps (+5, then +2, each with the time it saw) add 7 minutes",
      );

      // Late order: the time counts from now, not from the old ready time.
      const lateReady = new Date(Date.now() - 6 * MIN).toISOString();
      await admin.from("orders").update({ ready_at: lateReady }).eq("id", id);
      const before = Date.now();
      const late = await addTimeToOrder(counter, id, (await orderRow(id)).ready_at!, 10, new Date());
      const after = Date.now();
      row = await orderRow(id);
      const ready = Date.parse(row.ready_at!);
      record(
        late.ok && ready >= before + 10 * MIN - 1_000 && ready <= after + 10 * MIN + 1_000,
        "+10 on an order 6 minutes late sets ready_at to now + 10 minutes",
        `ready in ${((ready - after) / MIN).toFixed(2)} min`,
      );
      // A screen that still shows the old time is refused (no double add).
      const stale = await addTimeToOrder(owner, id, lateReady, 10, new Date());
      record(!stale.ok && stale.code === "conflict" && (await orderRow(id)).ready_at === row.ready_at, "a screen showing an old ready time is refused");
      await serveOrder(counter, id, new Date());
    }

    await closeOpenVisit();

    // --- 3. place_order vs close_visit, random timing ---------------------------------
    // Even rounds: nothing unserved, the screen confirms []. Odd rounds: order A
    // is pending and the screen confirmed [A]. Either way the racing order B
    // must never be cancelled: it lands in a new visit, or the close refuses.
    console.log(`\n3. place_order and close_visit at the same moment (${ROUNDS * 2} rounds)`);
    {
      const tally = { newVisit: 0, refused: 0, bad: 0 };
      for (let i = 0; i < ROUNDS * 2; i++) {
        const withPending = i % 2 === 1;
        const first = await placeOrder();
        await acceptOrder(counter, first, 5, new Date());
        await serveOrder(counter, first, new Date());
        const visitId = (await orderRow(first)).visit_id;
        const confirmed = withPending ? [await placeOrder()] : [];

        const [late, closed] = await Promise.all([
          placeOrder(),
          jitter(600).then(() => closeVisit(counter, visitId, confirmed)),
        ]);
        const row = await orderRow(late);
        const status = await visitStatus(visitId);
        const confirmedRows = await Promise.all(confirmed.map(orderRow));

        if (
          closed.ok &&
          status === "closed" &&
          row.visit_id !== visitId &&
          row.status === "pending" &&
          confirmedRows.every((o) => o.status === "cancelled" && o.cancelled_by === "staff")
        )
          tally.newVisit++;
        else if (
          !closed.ok &&
          closed.code === "open_orders" &&
          status === "open" &&
          row.visit_id === visitId &&
          row.status === "pending" &&
          confirmedRows.every((o) => o.status === "pending") &&
          closed.open_orders?.some((o) => o.id === late)
        )
          tally.refused++;
        else tally.bad++;

        await closeOpenVisit();
        await closeOpenVisit(); // after a refusal, the late order's new visit may also be open
      }
      const { data: stranded } = await admin
        .from("orders")
        .select("id, visits!inner(status)")
        .eq("table_id", table.id)
        .in("status", ["pending", "accepted"])
        .eq("visits.status", "closed");
      record(
        tally.bad === 0 && (stranded ?? []).length === 0,
        "a racing order is never cancelled and never left in a closed visit",
        `late order in new visit ${tally.newVisit}, close refused and listed it ${tally.refused}, inconsistent ${tally.bad}, stranded ${(stranded ?? []).length}`,
      );
    }

    // --- 4. Deterministic lock order (transaction held open with pg_sleep) -------------
    console.log("\n4. Forced overlap: a close holds the visit lock while an order arrives");
    {
      const first = await placeOrder();
      const visitId = (await orderRow(first)).visit_id;
      const started = Date.now();
      // The staff member confirmed [first]. While the close holds the lock, B arrives.
      const holder = hold(`
        select id from public.visits where id = '${visitId}' for update;
        select pg_sleep(3);
        select public.close_visit('${visitId}', array['${first}']::uuid[]);`);
      await holder.ready;
      const t0 = Date.now();
      const late = await placeOrder();
      const waited = Date.now() - t0;
      await holder.done;
      const row = await orderRow(late);
      const firstRow = await orderRow(first);
      record(
        (await visitStatus(visitId)) === "closed" &&
          firstRow.status === "cancelled" &&
          row.visit_id !== visitId &&
          row.status === "pending",
        "order placed during a confirmed close waits, then goes into a NEW visit (only the confirmed order is cancelled)",
        `waited ${secs(waited)} of the ${secs(Date.now() - started)} hold`,
      );

      console.log("\n   Reverse: an order transaction holds the visit while close runs");
      const visit2 = row.visit_id;
      const holder2 = hold(`
        select public.place_order('${table.id}', 'race test', '[{"menu_item_id":"${item.id}","quantity":1}]'::jsonb);
        select pg_sleep(3);`);
      await holder2.ready;
      const t1 = Date.now();
      // The screen saw only `late` and confirmed it; the held order is new.
      const refused = await closeVisit(counter, visit2, [late]);
      const waited2 = Date.now() - t1;
      await holder2.done;
      const lateRow = await orderRow(late);
      record(
        !refused.ok &&
          refused.code === "open_orders" &&
          (refused.open_orders ?? []).length === 2 &&
          lateRow.status === "pending" &&
          (await visitStatus(visit2)) === "open",
        "close waits for the in-flight order, refuses, lists both orders and cancels nothing",
        `waited ${secs(waited2)}; listed ${(refused.ok ? [] : (refused.open_orders ?? [])).length} orders`,
      );
      await closeOpenVisit();
    }

    // --- 5. Many identical requests at once -----------------------------------------
    console.log("\n5. Ten identical taps at once (Call Waiter, then Request Bill) on a table without a visit (6 rounds)");
    {
      let ok = 0;
      for (let i = 0; i < 6; i++) {
        const type = i % 2 === 0 ? "waiter" : "bill";
        const results = await Promise.all(Array.from({ length: 10 }, () => requestService(type)));
        const ids = new Set(results.map((r) => r.id));
        const created = results.filter((r) => r.status === 201).length;
        const visitIds = await tableVisitIds();
        const { data: open } = await admin
          .from("service_requests")
          .select("id")
          .eq("table_id", table.id)
          .eq("type", type)
          .eq("status", "open");
        const { count: openVisits } = await admin
          .from("visits")
          .select("id", { count: "exact", head: true })
          .eq("table_id", table.id)
          .eq("status", "open");
        if (ids.size === 1 && created === 1 && (open ?? []).length === 1 && openVisits === 1) ok++;
        else console.log(`   round ${i + 1}: ${ids.size} ids, ${created} created, ${(open ?? []).length} open, ${openVisits} open visits of ${visitIds.length}`);
        await closeOpenVisit();
      }
      record(ok === 6, "exactly one visit and one open request, every tap gets the same request", `${ok}/6 rounds`);
    }

    // --- 6. Message and request vs close_visit -----------------------------------------
    console.log(`\n6. A customer message and a request sent at the same moment as Close table (${ROUNDS} rounds)`);
    {
      const tally = { before: 0, after: 0, bad: 0 };
      for (let i = 0; i < ROUNDS; i++) {
        const opener = await sendMessage("Hello");
        const visitId = await messageVisit(opener);
        const [messageId, request, closed] = await Promise.all([
          sendMessage(`Race ${i}`),
          requestService("waiter"),
          jitter(600).then(() => closeVisit(counter, visitId, [])),
        ]);
        const msgVisit = await messageVisit(messageId);
        const req = await requestRow(request.id);
        const visitNow = await visitStatus(visitId);
        // Either it got in before the close (then the close marked the request
        // seen) or it waited and went into a new, open visit.
        const messageOk = msgVisit === visitId || (await visitStatus(msgVisit)) === "open";
        const requestOk =
          (req.visit_id === visitId && req.status === "seen") ||
          (req.visit_id !== visitId && req.status === "open" && (await visitStatus(req.visit_id)) === "open");
        if (!closed.ok || visitNow !== "closed" || !messageOk || !requestOk) tally.bad++;
        else if (msgVisit === visitId && req.visit_id === visitId) tally.before++;
        else tally.after++;
        await closeOpenVisit();
      }
      const { data: openInClosed } = await admin
        .from("service_requests")
        .select("id, visits!inner(status)")
        .eq("table_id", table.id)
        .eq("status", "open")
        .eq("visits.status", "closed");
      record(
        tally.bad === 0 && (openInClosed ?? []).length === 0,
        "each lands before the close (request then marked seen) or in a new open visit; no open request in a closed visit",
        `before the close ${tally.before}, in a new visit (at least one of the two) ${tally.after}, inconsistent ${tally.bad}`,
      );

      // Forced overlap: the close holds the lock; message and request arrive.
      const opener = await sendMessage("Hello");
      const visitId = await messageVisit(opener);
      const holder = hold(`
        select id from public.visits where id = '${visitId}' for update;
        select pg_sleep(3);
        select public.close_visit('${visitId}', '{}'::uuid[]);`);
      await holder.ready;
      const t0 = Date.now();
      const [messageId, request] = await Promise.all([sendMessage("During the close"), requestService("bill")]);
      const waited = Date.now() - t0;
      await holder.done;
      const msgVisit = await messageVisit(messageId);
      const req = await requestRow(request.id);
      record(
        (await visitStatus(visitId)) === "closed" &&
          msgVisit !== visitId &&
          req.visit_id === msgVisit &&
          req.status === "open" &&
          (await visitStatus(msgVisit)) === "open",
        "message and request sent during a close wait, then go into a NEW visit",
        `waited ${secs(waited)}`,
      );
      await closeOpenVisit();
    }

    // --- 7. Staff reply vs close_visit -------------------------------------------------
    console.log(`\n7. A staff reply at the same moment as Close table (${ROUNDS} rounds)`);
    {
      const tally = { saved: 0, refused: 0, bad: 0 };
      for (let i = 0; i < ROUNDS; i++) {
        const opener = await sendMessage("Hello");
        const visitId = await messageVisit(opener);
        const body = `Reply ${i} ${randomBytes(3).toString("hex")}`;
        const [replied, closed] = await Promise.all([
          jitter(300).then(() => sendStaffMessage(counter, demo.id, visitId, body, features)),
          jitter(300).then(() => closeVisit(owner, visitId, [])),
        ]);
        const { data: rows } = await admin.from("messages").select("visit_id").eq("body", body);
        const saved = rows ?? [];
        if (closed.ok && replied.ok && saved.length === 1 && saved[0].visit_id === visitId) tally.saved++;
        else if (closed.ok && !replied.ok && replied.code === "conflict" && saved.length === 0) tally.refused++;
        else tally.bad++;
        await closeOpenVisit();
      }
      record(
        tally.bad === 0,
        "a reply is either saved before the close or refused (never lost silently, never after)",
        `saved before ${tally.saved}, refused ${tally.refused}, inconsistent ${tally.bad}`,
      );

      // Forced overlap both ways.
      const opener = await sendMessage("Hello");
      const visitId = await messageVisit(opener);
      const holder = hold(`
        select id from public.visits where id = '${visitId}' for update;
        select pg_sleep(3);
        select public.close_visit('${visitId}', '{}'::uuid[]);`);
      await holder.ready;
      const t0 = Date.now();
      const refused = await sendStaffMessage(counter, demo.id, visitId, "During the close", features);
      const waited = Date.now() - t0;
      await holder.done;
      record(
        !refused.ok && refused.code === "conflict" && (await visitStatus(visitId)) === "closed",
        "a reply sent while a close holds the visit waits, then is refused",
        `waited ${secs(waited)}${refused.ok ? "" : `: ${refused.error}`}`,
      );

      const opener2 = await sendMessage("Hello again");
      const visit2 = await messageVisit(opener2);
      const holder2 = hold(`
        insert into public.messages (restaurant_id, visit_id, sender, body)
          values ('${demo.id}', '${visit2}', 'staff', 'Held reply');
        select pg_sleep(3);`);
      await holder2.ready;
      const t1 = Date.now();
      const closed = await closeVisit(counter, visit2, []);
      const waited2 = Date.now() - t1;
      await holder2.done;
      const { data: held } = await admin.from("messages").select("visit_id").eq("body", "Held reply").eq("visit_id", visit2);
      record(
        closed.ok && (held ?? []).length === 1 && (await visitStatus(visit2)) === "closed",
        "a close that starts during a reply waits for it: the reply is saved before the close",
        `waited ${secs(waited2)}`,
      );
    }

    // --- 8. Reference numbers for orders placed at the same moment (Insights) ------
    console.log(`\n8. Reference numbers for orders placed at the same moment (${ROUNDS * 2} orders at once)`);
    {
      await closeOpenVisit();
      const ids = await Promise.all(Array.from({ length: ROUNDS * 2 }, () => placeOrder()));
      const { data: rows } = await admin.from("orders").select("id, ref_no, visit_id").in("id", ids);
      const refs = (rows ?? []).map((r) => r.ref_no);
      const sorted = [...refs].sort((a, b) => a - b);
      const consecutive = sorted.every((n, i) => i === 0 || n === sorted[i - 1] + 1);
      const visits = new Set((rows ?? []).map((r) => r.visit_id));
      const { data: bill } = await admin.from("visits").select("ref_no").in("id", [...visits]);
      record(
        refs.length === ids.length && new Set(refs).size === ids.length && consecutive,
        "every order gets its own reference number, none skipped",
        `${refs.length} orders, O-${sorted[0]} to O-${sorted[sorted.length - 1]}`,
      );
      record(
        visits.size === 1 && (bill ?? []).length === 1 && Number.isInteger(bill?.[0]?.ref_no),
        "they share one bill, which has its own reference number",
        bill?.[0] ? `B-${bill[0].ref_no}` : "",
      );
      await closeOpenVisit();
    }

    // --- 9. Printed bills (K-11, C-13) ---------------------------------------------
    console.log(`
9. Print bill and close after printing (${ROUNDS} rounds of close vs a new order)`);
    {
      const restaurant: BillRestaurant = { name: "Race", currency_symbol: "Rs", settings: parseSettings({}) };
      const now = () => new Date();
      const getOrders = async () =>
        (await fetch(`${BASE}/api/t/${table.qr_token}/orders`).then((r) => r.json())) as {
          visit_id: string | null;
          bill: { token: string; printed_at: string } | null;
        };

      // a) the warning: an unserved order staff did not see is refused, then printed.
      await closeOpenVisit();
      const served = await placeOrder();
      const visitId = (await orderRow(served)).visit_id;
      await acceptOrder(counter, served, 10, now());
      await serveOrder(counter, served, now());
      const pending = await placeOrder();
      const refused = await prepareBill(counter, restaurant, visitId, [], now());
      const printed = await prepareBill(counter, restaurant, visitId, [pending], now());
      const token = printed.ok ? (await admin.from("visits").select("bill_token").eq("id", visitId).single()).data?.bill_token : null;
      record(
        !refused.ok && refused.code === "unserved" && refused.unserved.map((o) => o.id).join() === pending,
        "print is refused while an unserved order was not shown in the warning, and lists it",
        refused.ok ? "printed!" : refused.code,
      );
      record(
        printed.ok && printed.bill.order_ids.length === 2 && printed.bill.unserved.length === 1 && typeof token === "string" && token.length >= 32,
        "print with the warned order: both orders on the bill, a long random bill token is set",
        printed.ok ? `${printed.bill.order_ids.length} orders, token ${token?.length ?? 0} chars` : printed.error,
      );
      const again = await prepareBill(counter, restaurant, visitId, [pending], now());
      const tokenAgain = (await admin.from("visits").select("bill_token").eq("id", visitId).single()).data?.bill_token;
      record(again.ok && tokenAgain === token, "a reprint keeps the same digital bill link");
      const feed = await getOrders();
      record(feed.visit_id === visitId && feed.bill?.token === token, "the table's ordering page now has the bill");

      // b) an order rejected after printing: Yes refuses, nothing changes.
      if (printed.ok) {
        await admin.from("orders").update({ status: "rejected" }).eq("id", pending); // as the counter's Reject would
        const changed = await closeBilled(counter, visitId, printed.bill.order_ids);
        record(
          !changed.ok && changed.code === "bill_changed" && changed.removed.map((o) => o.id).join() === pending && (await visitStatus(visitId)) === "open",
          "close after print refuses when an order on the bill was rejected since (table stays open)",
          changed.ok ? "closed!" : changed.code,
        );
      }

      // c) double tap Yes / two screens: exactly one close, unserved bill orders served.
      const fresh = await placeOrder();
      const bill2 = await prepareBill(counter, restaurant, visitId, [fresh], now());
      if (!bill2.ok) throw new Error(`print failed: ${bill2.error}`);
      const results = await Promise.all([
        closeBilled(counter, visitId, bill2.bill.order_ids),
        closeBilled(counter, visitId, bill2.bill.order_ids),
        closeBilled(owner, visitId, bill2.bill.order_ids),
      ]);
      const oks = results.filter((r) => r.ok);
      const conflicts = results.filter((r) => !r.ok && r.code === "conflict");
      const freshRow = await orderRow(fresh);
      record(
        oks.length === 1 && conflicts.length === 2 && (await visitStatus(visitId)) === "closed" && freshRow.status === "served",
        "three Yes taps at once (two screens): one closes, the others are told it was already closed; the unserved order is served",
        `${oks.length} closed, ${conflicts.length} conflicts, order ${freshRow.status}`,
      );
      const afterClose = await getOrders();
      const visitEnd = (await fetch(`${BASE}/api/t/${table.qr_token}/bill?visit=${visitId}`).then((r) => r.json())) as {
        found: boolean;
        closed: boolean;
        served: boolean;
        bill: { token: string } | null;
      };
      record(
        afterClose.visit_id === null &&
          afterClose.bill === null &&
          visitEnd.found &&
          visitEnd.closed &&
          visitEnd.served &&
          visitEnd.bill?.token === token,
        "after closing: a new phone sees no bill; a phone that remembers the visit learns it closed, with its bill and a served order (SRS 8.1)",
      );

      // d) Yes at the same moment as a customer's new order. Either the order is
      // first (close refuses and names it) or the close is first (the order
      // starts a new visit). Never a closed visit holding an order nobody billed.
      let closedFirst = 0;
      let orderFirst = 0;
      let bad = 0;
      for (let round = 0; round < ROUNDS; round++) {
        await closeOpenVisit();
        const o = await placeOrder();
        const v = (await orderRow(o)).visit_id;
        const b = await prepareBill(counter, restaurant, v, [o], now());
        if (!b.ok) throw new Error(`print failed: ${b.error}`);
        const [close, late] = await Promise.all([
          jitter(120).then(() => closeBilled(counter, v, b.bill.order_ids)),
          jitter(60).then(() => placeOrder()),
        ]);
        const lateVisit = (await orderRow(late)).visit_id;
        if (close.ok && lateVisit !== v && (await visitStatus(v)) === "closed") closedFirst++;
        else if (!close.ok && close.code === "bill_changed" && close.added.some((x) => x.id === late) && lateVisit === v && (await visitStatus(v)) === "open") orderFirst++;
        else bad++;
      }
      record(bad === 0, "Yes vs a new order at the same moment: never closes over an unbilled order", `${closedFirst} closed first, ${orderFirst} order first, ${bad} wrong`);
      await closeOpenVisit();
    }
  } finally {
    await cleanup();
  }
}

main()
  .catch((error: unknown) => {
    failures++;
    console.error(`ERROR  ${error instanceof Error ? error.message : error}`);
  })
  .then(() => {
    console.log(failures === 0 ? "\nAll race checks passed." : `\n${failures} check(s) FAILED.`);
    process.exit(failures === 0 ? 0 : 1);
  });
