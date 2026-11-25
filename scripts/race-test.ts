// Concurrency checks for the counter (Phase 4). Needs the dev server running
// (customer orders and cancels go through the real customer API).
//   npm run dev        (in another terminal)
//   npm run test:race
//
// Uses a temporary table in the demo restaurant, real counter and owner
// sessions (RLS applies) and the same operations the counter server actions
// run. Temporarily allows customer cancel; the original settings are restored
// exactly. Every order, visit and the table itself are removed at the end.
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { acceptOrder, bumpOrder, closeVisit, serveOrder } from "@/lib/counter/operations";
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
// The customer side goes through HTTP and the Next.js route, so it reaches the
// database later than a direct staff call. A random head start for the faster
// side makes both orders of arrival (and true overlaps) happen.
const jitter = (max: number) => sleep(Math.floor(Math.random() * max));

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

  const cleanup = async () => {
    await admin.from("restaurants").update({ settings: originalSettings }).eq("id", demo.id);
    const { data: after } = await admin.from("restaurants").select("settings").eq("id", demo.id).single();
    const restored = JSON.stringify(after?.settings) === JSON.stringify(originalSettings);
    await admin.from("orders").delete().eq("table_id", table.id);
    await admin.from("visits").delete().eq("table_id", table.id);
    await admin.from("tables").delete().eq("id", table.id);
    const { count } = await admin.from("visits").select("id", { count: "exact", head: true }).eq("table_id", table.id);
    await counter.auth.signOut({ scope: "local" });
    await owner.auth.signOut({ scope: "local" });
    console.log(`\nCleanup: settings restored exactly: ${restored ? "yes" : "NO"}; test table, visits and orders removed: ${count === 0 ? "yes" : "NO"}.`);
    if (!restored || count !== 0) failures++;
  };

  try {
    await admin
      .from("restaurants")
      .update({ settings: { ...(originalSettings as object), customer_can_cancel_order: true } })
      .eq("id", demo.id);

    const placeOrder = async () => {
      const res = await fetch(`${BASE}/api/t/${table.qr_token}/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: [{ menu_item_id: item.id, quantity: 1 }] }),
      });
      const body = (await res.json()) as { order?: { id: string } };
      if (res.status !== 201 || !body.order) throw new Error(`place order HTTP ${res.status}`);
      return body.order.id;
    };
    const customerCancel = (orderId: string) =>
      fetch(`${BASE}/api/t/${table.qr_token}/orders/${orderId}/cancel`, { method: "POST" }).then((r) => r.status);
    const orderRow = async (id: string) =>
      (await admin.from("orders").select("status, cancelled_by, ready_at, visit_id").eq("id", id).single()).data!;
    const openVisit = async () =>
      (await admin.from("visits").select("id").eq("table_id", table.id).eq("status", "open").maybeSingle()).data?.id ?? null;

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

    // --- 2. Two +5 for the same ready_at -------------------------------------------
    console.log(`\n2. Two +5 min taps for the same ready_at, two screens (${ROUNDS} rounds)`);
    {
      let ok = 0;
      for (let i = 0; i < ROUNDS; i++) {
        const id = await placeOrder();
        const accepted = await acceptOrder(counter, id, 20, new Date());
        if (!accepted.ok || !accepted.ready_at) throw new Error("accept failed");
        const shown = accepted.ready_at;
        const [a, b] = await Promise.all([bumpOrder(counter, id, shown), bumpOrder(owner, id, shown)]);
        const row = await orderRow(id);
        const added = Date.parse(row.ready_at!) - Date.parse(shown);
        if ([a.ok, b.ok].filter(Boolean).length === 1 && added === 5 * MIN) ok++;
        else console.log(`   round ${i + 1}: a=${a.ok} b=${b.ok} added=${added / MIN} min`);
      }
      record(ok === ROUNDS, "exactly one +5 applies and ready_at moves by exactly 5 minutes", `${ok}/${ROUNDS} rounds`);
      // A deliberate second tap after the first one (new ready_at) adds again.
      const id = await placeOrder();
      const accepted = await acceptOrder(counter, id, 10, new Date());
      const first = await bumpOrder(counter, id, accepted.ok ? accepted.ready_at! : "");
      const second = await bumpOrder(counter, id, first.ok ? first.ready_at! : "");
      const row = await orderRow(id);
      record(
        first.ok && second.ok && accepted.ok && Date.parse(row.ready_at!) - Date.parse(accepted.ready_at!) === 10 * MIN,
        "two separate taps (each with the time it saw) add 10 minutes",
      );
      await serveOrder(counter, id, new Date());
    }

    // Clear the table for the visit tests.
    const visitNow = await openVisit();
    if (visitNow) await closeVisit(counter, visitNow, true);

    // --- 3. place_order vs close_visit, random timing ---------------------------------
    console.log(`\n3. place_order and close_visit at the same moment (${ROUNDS * 2} rounds)`);
    {
      const tally = { newVisit: 0, refused: 0, cancelledByClose: 0, bad: 0 };
      for (let i = 0; i < ROUNDS * 2; i++) {
        const cancelOpen = i % 2 === 1;
        // An open visit whose only order is served (so a plain close is allowed).
        const first = await placeOrder();
        await acceptOrder(counter, first, 5, new Date());
        await serveOrder(counter, first, new Date());
        const visitId = (await orderRow(first)).visit_id;

        const [newId, closed] = await Promise.all([
          placeOrder(),
          jitter(600).then(() => closeVisit(counter, visitId, cancelOpen)),
        ]);
        const row = await orderRow(newId);
        const { data: visit } = await admin.from("visits").select("status").eq("id", visitId).single();

        if (closed.ok && row.visit_id !== visitId && row.status === "pending") tally.newVisit++;
        else if (closed.ok && cancelOpen && row.visit_id === visitId && row.status === "cancelled") tally.cancelledByClose++;
        else if (!closed.ok && closed.code === "open_orders" && visit?.status === "open" && row.visit_id === visitId) tally.refused++;
        else tally.bad++;

        const leftover = await openVisit();
        if (leftover) await closeVisit(counter, leftover, true);
      }
      const { data: stranded } = await admin
        .from("orders")
        .select("id, visits!inner(status)")
        .eq("table_id", table.id)
        .in("status", ["pending", "accepted"])
        .eq("visits.status", "closed");
      record(
        tally.bad === 0 && (stranded ?? []).length === 0,
        "never a pending order in a closed visit",
        `late order in new visit ${tally.newVisit}, close refused ${tally.refused}, cancelled by confirmed close ${tally.cancelledByClose}, inconsistent ${tally.bad}, stranded ${(stranded ?? []).length}`,
      );
    }

    // --- 4. Deterministic lock order (transaction held open with pg_sleep) -------------
    console.log("\n4. Forced overlap: a close holds the visit lock while an order arrives");
    {
      const first = await placeOrder();
      await acceptOrder(counter, first, 5, new Date());
      await serveOrder(counter, first, new Date());
      const visitId = (await orderRow(first)).visit_id;
      const started = Date.now();
      const holder = sql(`begin;
        select id from public.visits where id = '${visitId}' for update;
        select pg_sleep(3);
        select public.close_visit('${visitId}', false);
        commit;`);
      await sleep(800);
      const t0 = Date.now();
      const newId = await placeOrder();
      const waited = Date.now() - t0;
      await holder;
      const row = await orderRow(newId);
      const { data: visit } = await admin.from("visits").select("status").eq("id", visitId).single();
      record(
        visit?.status === "closed" && row.visit_id !== visitId && row.status === "pending",
        "order placed during a close waits, then goes into a NEW visit",
        `waited ${(waited / 1000).toFixed(1)} s of the ${((Date.now() - started) / 1000).toFixed(1)} s hold; old visit ${visit?.status}`,
      );

      console.log("\n   Reverse: an order transaction holds the visit while close runs");
      const visit2 = (await orderRow(newId)).visit_id;
      await acceptOrder(counter, newId, 5, new Date());
      await serveOrder(counter, newId, new Date());
      const holder2 = sql(`begin;
        select public.place_order('${table.id}', 'race test', '[{"menu_item_id":"${item.id}","quantity":1}]'::jsonb);
        select pg_sleep(3);
        commit;`);
      await sleep(800);
      const t1 = Date.now();
      const refused = await closeVisit(counter, visit2, false);
      const waited2 = Date.now() - t1;
      await holder2;
      const { data: v2 } = await admin.from("visits").select("status").eq("id", visit2).single();
      record(
        !refused.ok && refused.code === "open_orders" && v2?.status === "open",
        "close waits for the in-flight order, sees it and refuses without confirmation",
        `waited ${(waited2 / 1000).toFixed(1)} s; visit ${v2?.status}`,
      );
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
