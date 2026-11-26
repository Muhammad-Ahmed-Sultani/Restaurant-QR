// Proves restaurant isolation with real user sessions (not the service role).
//   npm run verify:rls     (run npm run seed first)
//
// Creates a temporary second restaurant + owner, plus temporary "canary" rows in
// the demo restaurant. Every update/delete attempt targets only those canaries
// (or rows that have no client grant at all), so a broken policy cannot damage
// real demo data. Everything created here is removed at the end.
import { randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { generateQrToken } from "@/lib/tokens";
import { requireEnv } from "./lib/env";

const TABLES = [
  "restaurants",
  "staff",
  "tables",
  "categories",
  "menu_items",
  "visits",
  "orders",
  "order_items",
  "messages",
  "service_requests",
] as const;
type TableName = (typeof TABLES)[number];
type Row = Record<string, unknown>;

const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
const anonKey = requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
const serviceKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");
const demoPassword = requireEnv("DEMO_STAFF_PASSWORD");

const clientOptions = { auth: { autoRefreshToken: false, persistSession: false } };
// Untyped on purpose: the checks loop over table names generically.
const newClient = (key: string): SupabaseClient => createClient(url, key, clientOptions);
const admin = newClient(serviceKey);

const run = randomBytes(4).toString("hex");
const SENTINEL = "2000-01-01T00:00:00+00:00";
const BUCKET = "menu-images";

// --- result log ---------------------------------------------------------------
let failures = 0;
function record(pass: boolean, name: string, detail = "") {
  if (!pass) failures++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}

function must<T>(result: { data: T; error: { message: string } | null }, what: string): T {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data;
}

const tenantColumn = (table: TableName) => (table === "restaurants" ? "id" : "restaurant_id");
const keyColumn = (table: TableName) => (table === "staff" ? "user_id" : "id");

// --- cleanup bookkeeping ------------------------------------------------------
const cleanup: (() => PromiseLike<unknown>)[] = [];

async function signIn(email: string, password: string) {
  const client = newClient(anonKey);
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.user) throw new Error(`Sign-in failed for ${email}: ${error?.message}`);
  // Local scope: revoke only this script's session, not the user's other logins.
  cleanup.push(() => client.auth.signOut({ scope: "local" }));
  return { client, userId: data.user.id };
}

async function main() {
  // --- demo restaurant and its users (from npm run seed) ------------------------
  const demo = must(
    await admin.from("restaurants").select("id").eq("slug", "demo").maybeSingle(),
    "Read demo restaurant",
  ) as Row | null;
  if (!demo) throw new Error('Demo restaurant not found. Run "npm run seed" first.');
  const demoId = String(demo.id);

  // --- canary rows in the demo restaurant (created here, deleted at the end) ----
  const insertAdmin = async (table: TableName, values: Row) => {
    const row = must(await admin.from(table).insert(values).select().single(), `Create ${table}`) as Row;
    return String(row.id);
  };
  const canary: Partial<Record<TableName, string>> = {};
  canary.tables = await insertAdmin("tables", {
    restaurant_id: demoId,
    label: `RLS-${run}`,
    qr_token: generateQrToken(),
  });
  cleanup.push(() => admin.from("tables").delete().eq("id", canary.tables!));
  canary.categories = await insertAdmin("categories", { restaurant_id: demoId, name: `RLS ${run}` });
  cleanup.push(() => admin.from("categories").delete().eq("id", canary.categories!));
  canary.menu_items = await insertAdmin("menu_items", {
    restaurant_id: demoId,
    category_id: canary.categories,
    name: `RLS ${run}`,
    price: 1,
  });
  cleanup.push(() => admin.from("menu_items").delete().eq("id", canary.menu_items!));
  // Created open (messages and requests can only be added to an open visit),
  // closed right after its child rows exist.
  canary.visits = await insertAdmin("visits", {
    restaurant_id: demoId,
    table_id: canary.tables,
  });
  cleanup.push(() => admin.from("visits").delete().eq("id", canary.visits!));
  canary.orders = await insertAdmin("orders", {
    restaurant_id: demoId,
    visit_id: canary.visits,
    table_id: canary.tables,
    status: "served",
    total: 1,
  });
  cleanup.push(() => admin.from("orders").delete().eq("id", canary.orders!));
  canary.order_items = await insertAdmin("order_items", {
    restaurant_id: demoId,
    order_id: canary.orders,
    menu_item_id: canary.menu_items,
    name_snapshot: `RLS ${run}`,
    price_snapshot: 1,
    quantity: 1,
  });
  canary.messages = await insertAdmin("messages", {
    restaurant_id: demoId,
    visit_id: canary.visits,
    sender: "customer",
    body: "RLS test",
  });
  cleanup.push(() => admin.from("messages").delete().eq("visit_id", canary.visits!));
  canary.service_requests = await insertAdmin("service_requests", {
    restaurant_id: demoId,
    visit_id: canary.visits,
    table_id: canary.tables,
    type: "waiter",
    status: "seen",
  });
  cleanup.push(() => admin.from("service_requests").delete().eq("visit_id", canary.visits!));
  must(
    await admin
      .from("visits")
      .update({ status: "closed", closed_at: new Date().toISOString() })
      .eq("id", canary.visits),
    "Close canary visit",
  );
  // Cleanup runs in reverse: requests, messages, order (+items), visit, item, category, table.

  // --- second restaurant with its own owner ------------------------------------
  const otherId = await insertAdmin("restaurants", {
    name: `RLS Test ${run}`,
    slug: `rls-test-${run}`,
    currency_symbol: "X",
  });
  const otherEmail = `rls-owner-${run}@example.test`;
  const otherPassword = randomBytes(18).toString("base64url");
  const created = await admin.auth.admin.createUser({
    email: otherEmail,
    password: otherPassword,
    email_confirm: true,
  });
  if (created.error || !created.data.user) throw new Error(`Create test owner: ${created.error?.message}`);
  const otherUserId = created.data.user.id;
  // Deleting the restaurant cascades to its staff and tables; then the auth user.
  cleanup.unshift(() => admin.auth.admin.deleteUser(otherUserId));
  cleanup.unshift(() => admin.from("restaurants").delete().eq("id", otherId));
  must(
    await admin.from("staff").insert({
      user_id: otherUserId,
      restaurant_id: otherId,
      role: "owner",
      display_name: "RLS Test Owner",
    }),
    "Create test owner staff row",
  );
  await insertAdmin("tables", { restaurant_id: otherId, label: "T1", qr_token: generateQrToken() });

  const other = await signIn(otherEmail, otherPassword);
  const counter = await signIn("counter@demo.test", demoPassword);
  const owner = await signIn("owner@demo.test", demoPassword);
  const anon = newClient(anonKey);

  const rowKey = (table: TableName): [string, string] => {
    if (table === "restaurants") return ["id", demoId];
    if (table === "staff") return ["user_id", counter.userId];
    return ["id", canary[table]!];
  };

  // --- helpers that look through the service role to confirm nothing changed ---
  async function adminRow(table: TableName) {
    const [col, val] = rowKey(table);
    return must(
      await admin.from(table).select("created_at").eq(col, val).maybeSingle(),
      `Read ${table}`,
    ) as Row | null;
  }

  async function expectNoUpdate(client: SupabaseClient, who: string, table: TableName) {
    const [col, val] = rowKey(table);
    const before = await adminRow(table);
    const { data, error } = await client
      .from(table)
      .update({ created_at: SENTINEL })
      .eq(tenantColumn(table), demoId)
      .eq(col, val)
      .select("created_at");
    const after = await adminRow(table);
    const changed = after?.created_at !== before?.created_at;
    if (changed) {
      // Put the original value back so the demo data stays intact.
      await admin.from(table).update({ created_at: before?.created_at }).eq(col, val);
    }
    const blocked = !changed && (error !== null || (data ?? []).length === 0);
    record(blocked, `${who} cannot update demo ${table}`, error ? error.code ?? "" : "0 rows");
  }

  async function expectNoDelete(client: SupabaseClient, who: string, table: TableName) {
    const [col, val] = rowKey(table);
    const { data, error } = await client
      .from(table)
      .delete()
      .eq(tenantColumn(table), demoId)
      .eq(col, val)
      .select(keyColumn(table));
    const stillThere = (await adminRow(table)) !== null;
    const blocked = stillThere && (error !== null || (data ?? []).length === 0);
    record(blocked, `${who} cannot delete demo ${table}`, error ? error.code ?? "" : "0 rows");
  }

  async function expectInsertDenied(client: SupabaseClient, who: string, table: TableName, values: Row) {
    const { data, error } = await client.from(table).insert(values).select(keyColumn(table));
    if (!error && data) {
      for (const row of data as Row[]) {
        await admin.from(table).delete().eq(keyColumn(table), String(row[keyColumn(table)]));
      }
    }
    record(error?.code === "42501", `${who} cannot insert ${table} for the demo restaurant`, error?.code ?? "inserted!");
  }

  async function countDemoRows(client: SupabaseClient, table: TableName) {
    const { data, error } = await client.from(table).select("*").eq(tenantColumn(table), demoId);
    return { rows: (data ?? []).length, error };
  }

  const demoInserts: Record<TableName, Row> = {
    restaurants: { name: `RLS ${run}`, slug: `rls-x-${run}`, currency_symbol: "X" },
    staff: { user_id: other.userId, restaurant_id: demoId, role: "owner", display_name: "x" },
    tables: { restaurant_id: demoId, label: `X-${run}`, qr_token: generateQrToken() },
    categories: { restaurant_id: demoId, name: `X ${run}` },
    menu_items: { restaurant_id: demoId, category_id: canary.categories, name: `X ${run}`, price: 1 },
    visits: { restaurant_id: demoId, table_id: canary.tables, status: "closed" },
    orders: { restaurant_id: demoId, visit_id: canary.visits, table_id: canary.tables },
    order_items: {
      restaurant_id: demoId,
      order_id: canary.orders,
      name_snapshot: "x",
      price_snapshot: 1,
      quantity: 1,
    },
    messages: { restaurant_id: demoId, visit_id: canary.visits, sender: "staff", body: "x" },
    service_requests: {
      restaurant_id: demoId,
      visit_id: canary.visits,
      table_id: canary.tables,
      type: "waiter",
    },
  };

  // --- 1. controls: demo staff really can read their own data -------------------
  console.log("\n1. Controls (demo staff can read their own restaurant)");
  for (const table of TABLES) {
    const { rows, error } = await countDemoRows(counter.client, table);
    record(!error && rows > 0, `demo counter reads demo ${table}`, error?.code ?? `${rows} rows`);
  }
  {
    const { rows } = await countDemoRows(owner.client, "staff");
    record(rows >= 2, "demo owner reads all demo staff", `${rows} rows`);
    const { data } = await other.client.from("restaurants").select("id");
    const ids = (data ?? []).map((r: Row) => r.id);
    record(ids.length === 1 && ids[0] === otherId, "second owner reads only their own restaurant");
  }

  // --- 2. second owner is isolated from the demo restaurant ---------------------
  console.log("\n2. Second restaurant's owner vs demo restaurant");
  for (const table of TABLES) {
    const { rows, error } = await countDemoRows(other.client, table);
    record(!error && rows === 0, `second owner sees 0 demo ${table}`, error?.code ?? `${rows} rows`);
  }
  for (const table of TABLES) await expectNoUpdate(other.client, "second owner", table);
  for (const table of TABLES) await expectNoDelete(other.client, "second owner", table);
  for (const table of TABLES) {
    await expectInsertDenied(other.client, "second owner", table, demoInserts[table]);
  }

  // --- 3. demo counter cannot change menu, tables or settings --------------------
  console.log("\n3. Demo counter vs owner-only data");
  for (const table of ["menu_items", "categories", "tables"] as const) {
    await expectInsertDenied(counter.client, "demo counter", table, demoInserts[table]);
    await expectNoUpdate(counter.client, "demo counter", table);
    await expectNoDelete(counter.client, "demo counter", table);
  }
  await expectNoUpdate(counter.client, "demo counter", "restaurants");

  // --- 4. allowed writes still work (so the denials above are not blanket) ------
  console.log("\n4. Allowed writes");
  {
    const item = await adminRow("menu_items");
    const { data, error } = await owner.client
      .from("menu_items")
      .update({ created_at: item?.created_at })
      .eq("id", canary.menu_items!)
      .select("id");
    record(!error && data?.length === 1, "demo owner can update demo menu_items", error?.code ?? "");

    const { data: orders, error: orderError } = await counter.client
      .from("orders")
      .update({ status: "served" })
      .eq("id", canary.orders!)
      .select("id");
    record(!orderError && orders?.length === 1, "demo counter can update demo orders", orderError?.code ?? "");
  }
  // Staff messages need an open visit; they are checked in section 9.

  // --- 5. anon (customers never use it) reads nothing -----------------------------
  console.log("\n5. Anon key");
  for (const table of TABLES) {
    const { data, error } = await anon.from(table).select("*").limit(1);
    const blocked = error !== null || (data ?? []).length === 0;
    record(blocked, `anon cannot read ${table}`, error?.code ?? `${(data ?? []).length} rows`);
  }

  // --- 6. place_order(): service role only ----------------------------------------
  // Runs against the canary table and canary item, so any order or visit it
  // creates (even by mistake) is removed with the canaries.
  console.log("\n6. place_order() function");
  cleanup.push(() => admin.from("visits").delete().eq("table_id", canary.tables!).neq("id", canary.visits!));
  cleanup.push(() => admin.from("orders").delete().eq("table_id", canary.tables!).neq("id", canary.orders!));
  // Messages and requests in those visits (sections 7 and 9) go first.
  cleanup.push(async () => {
    const { data } = await admin.from("visits").select("id").eq("table_id", canary.tables!).neq("id", canary.visits!);
    const ids = (data ?? []).map((v: Row) => String(v.id));
    return ids.length ? admin.from("messages").delete().in("visit_id", ids) : null;
  });
  cleanup.push(() =>
    admin.from("service_requests").delete().eq("table_id", canary.tables!).neq("visit_id", canary.visits!),
  );
  const orderArgs = {
    p_table_id: canary.tables,
    p_note: "",
    p_items: [{ menu_item_id: canary.menu_items, quantity: 2 }],
  };
  for (const [who, client] of [
    ["anon", anon],
    ["demo counter", counter.client],
    ["demo owner", owner.client],
    ["second owner", other.client],
  ] as const) {
    const { error } = await client.rpc("place_order", orderArgs);
    record(error?.code === "42501", `${who} cannot call place_order`, error?.code ?? "called!");
  }
  {
    const { data, error } = await admin.rpc("place_order", orderArgs);
    const order = error
      ? null
      : ((await admin.from("orders").select("total, visit_id").eq("id", String(data)).maybeSingle()).data as Row | null);
    record(
      !error && Number(order?.total) === 2,
      "service role can place an order (total from database price)",
      error?.message ?? `total ${order?.total}`,
    );
    const foreign = await admin.rpc("place_order", {
      ...orderArgs,
      p_table_id: (must(
        await admin.from("tables").select("id").eq("restaurant_id", otherId).limit(1).single(),
        "Read second restaurant table",
      ) as Row).id,
    });
    record(
      foreign.error?.message === "items_unavailable",
      "place_order rejects an item from another restaurant",
      foreign.error?.message ?? "accepted!",
    );
  }

  // --- 7. close_visit(): staff of the visit's own restaurant only ----------------------
  // Uses the open visit that section 6 created on the canary table (it holds one
  // pending order). The section 6 cleanup removes it together with its orders.
  console.log("\n7. close_visit() function");
  {
    const visitRow = must(
      await admin.from("visits").select("id").eq("table_id", canary.tables!).eq("status", "open").maybeSingle(),
      "Read canary open visit",
    ) as Row | null;
    if (!visitRow) throw new Error("No open canary visit (section 6 did not place an order).");
    const visitId = String(visitRow.id);
    const visitState = async () => {
      const visit = must(await admin.from("visits").select("status").eq("id", visitId).single(), "Read visit") as Row;
      const orders = must(
        await admin.from("orders").select("id, status, cancelled_by").eq("visit_id", visitId),
        "Read visit orders",
      ) as Row[];
      return { status: String(visit.status), orders };
    };
    const untouched = async () => {
      const s = await visitState();
      return s.status === "open" && s.orders.length > 0 && s.orders.every((o) => o.status === "pending");
    };

    const openIds = (await visitState()).orders.map((o) => String((o as Row).id));
    const close = (client: SupabaseClient, ids: string[]) =>
      client.rpc("close_visit", { p_visit_id: visitId, p_cancel_order_ids: ids });

    const anonClose = await close(anon, openIds);
    record(anonClose.error?.code === "42501" && (await untouched()), "anon cannot call close_visit", anonClose.error?.code ?? "called!");

    const otherClose = await close(other.client, openIds);
    record(
      otherClose.error?.message === "visit_not_found" && (await untouched()),
      "second owner cannot close a demo visit",
      otherClose.error?.message ?? "closed!",
    );

    const refused = await close(counter.client, []);
    let listed: Row[] = [];
    try {
      listed = JSON.parse(refused.error?.details ?? "[]") as Row[];
    } catch {}
    record(
      refused.error?.message === "open_orders" &&
        (await untouched()) &&
        listed.length === openIds.length &&
        listed.every((o) => openIds.includes(String(o.id)) && Number(o.total) === 2 && String(o.summary).includes("2×")),
      "close_visit refuses while orders are unserved and lists them (no confirmation)",
      refused.error?.message ?? "closed!",
    );

    const wrong = await close(counter.client, [randomUUID()]);
    record(
      wrong.error?.message === "open_orders" && (await untouched()),
      "close_visit refuses when the confirmed ids do not cover every unserved order",
      wrong.error?.message ?? "closed!",
    );

    // An open waiter request in this visit: closing must mark it seen.
    const request = await admin.rpc("customer_request_service", { p_table_id: canary.tables, p_type: "waiter" });
    const requestId = String((request.data as Row | null)?.id);
    const closed = await close(counter.client, openIds);
    const after = await visitState();
    const requestAfter = must(
      await admin.from("service_requests").select("status, seen_at, visit_id").eq("id", requestId).single(),
      "Read request",
    ) as Row;
    record(
      !request.error &&
        requestAfter.visit_id === visitId &&
        !closed.error &&
        after.status === "closed" &&
        after.orders.every((o) => o.status === "cancelled" && o.cancelled_by === "staff") &&
        requestAfter.status === "seen" &&
        requestAfter.seen_at !== null,
      "demo counter closes with the confirmed orders: they are cancelled, open requests marked seen",
      closed.error?.message ?? request.error?.message ?? `visit ${after.status}, request ${requestAfter.status}`,
    );

    const again = await close(counter.client, openIds);
    record(again.error?.message === "visit_not_open", "closing an already closed visit is refused", again.error?.message ?? "closed twice!");
  }

  // --- 8. storage: owners write only to their own restaurant folder ------------------
  console.log("\n8. Storage bucket menu-images");
  const file = () => new Blob(["rls test"], { type: "text/plain" });
  const demoPath = `${demoId}/rls-test-${run}.txt`;
  const otherPath = `${otherId}/rls-test-${run}.txt`;
  cleanup.unshift(() => admin.storage.from(BUCKET).remove([demoPath, otherPath]));
  const upload = (client: SupabaseClient, path: string) =>
    client.storage.from(BUCKET).upload(path, file());

  record((await upload(other.client, demoPath)).error !== null, "second owner cannot upload to demo folder");
  record((await upload(counter.client, demoPath)).error !== null, "demo counter cannot upload images");
  record((await upload(anon, demoPath)).error !== null, "anon cannot upload images");
  const own = await upload(other.client, otherPath);
  record(own.error === null, "second owner can upload to own folder", own.error?.message ?? "");
  const publicUrl = admin.storage.from(BUCKET).getPublicUrl(otherPath).data.publicUrl;
  const publicRead = own.error === null ? (await fetch(publicUrl)).status : 0;
  record(publicRead === 200, "uploaded image is publicly readable", `HTTP ${publicRead}`);

  // --- 9. chat and service requests (Phase 5) ---------------------------------------
  // On the canary table. The section 6 cleanup removes the visits, messages and
  // requests created here.
  console.log("\n9. Chat and service requests");
  {
    const sendArgs = { p_table_id: canary.tables, p_body: "Hello from the table" };
    const requestArgs = { p_table_id: canary.tables, p_type: "bill" };
    for (const [who, client] of [
      ["anon", anon],
      ["demo counter", counter.client],
      ["demo owner", owner.client],
      ["second owner", other.client],
    ] as const) {
      const send = await client.rpc("customer_send_message", sendArgs);
      record(send.error?.code === "42501", `${who} cannot call customer_send_message`, send.error?.code ?? "called!");
      const req = await client.rpc("customer_request_service", requestArgs);
      record(req.error?.code === "42501", `${who} cannot call customer_request_service`, req.error?.code ?? "called!");
    }
    for (const [who, client] of [
      ["anon", anon],
      ["demo counter", counter.client],
      ["service role", admin],
    ] as const) {
      const lock = await client.rpc("lock_open_visit", { p_table_id: canary.tables, p_restaurant_id: demoId });
      record(lock.error?.code === "42501", `${who} cannot call the internal lock_open_visit`, lock.error?.code ?? "called!");
    }

    // The canary table has no open visit now (section 7 closed it): a message creates one.
    const sent = await admin.rpc("customer_send_message", { ...sendArgs, p_body: "  Hello from the table \n" });
    const message = sent.data as Row | null;
    const visitId = String(message?.visit_id);
    const visit = must(await admin.from("visits").select("status").eq("id", visitId).maybeSingle(), "Read visit") as Row | null;
    record(
      !sent.error && message?.sender === "customer" && message?.body === "Hello from the table" && visit?.status === "open",
      "service role: a customer message creates the visit lazily (body trimmed)",
      sent.error?.message ?? `visit ${visit?.status}`,
    );
    const tooLong = await admin.rpc("customer_send_message", { ...sendArgs, p_body: "x".repeat(501) });
    const blank = await admin.rpc("customer_send_message", { ...sendArgs, p_body: "   " });
    record(
      tooLong.error?.message === "invalid_body" && blank.error?.message === "invalid_body",
      "customer messages must be 1 to 500 characters after trimming",
    );

    const first = await admin.rpc("customer_request_service", requestArgs);
    const second = await admin.rpc("customer_request_service", requestArgs);
    const openBills = must(
      await admin.from("service_requests").select("id").eq("visit_id", visitId).eq("type", "bill").eq("status", "open"),
      "Read requests",
    ) as Row[];
    const firstRow = (first.data ?? {}) as Row;
    const secondRow = (second.data ?? {}) as Row;
    record(
      !first.error &&
        !second.error &&
        firstRow.created === true &&
        secondRow.created === false &&
        firstRow.id === secondRow.id &&
        firstRow.visit_id === visitId &&
        openBills.length === 1,
      "a repeated request returns the open one instead of a duplicate",
      first.error?.message ?? second.error?.message ?? `${openBills.length} open`,
    );
    const badType = await admin.rpc("customer_request_service", { ...requestArgs, p_type: "dessert" });
    record(badType.error?.message === "invalid_type", "unknown request types are rejected", badType.error?.message ?? "accepted!");

    const duplicate = await admin
      .from("service_requests")
      .insert({ restaurant_id: demoId, visit_id: visitId, table_id: canary.tables, type: "bill" });
    record(duplicate.error?.code === "23505", "the database allows one open request per type and visit", duplicate.error?.code ?? "inserted!");

    const reply = await counter.client
      .from("messages")
      .insert({ restaurant_id: demoId, visit_id: visitId, sender: "staff", body: "On our way" })
      .select("id");
    record(!reply.error && reply.data?.length === 1, "demo counter can reply in an open demo visit", reply.error?.code ?? "");
    const spoof = await counter.client
      .from("messages")
      .insert({ restaurant_id: demoId, visit_id: visitId, sender: "customer", body: "spoof" });
    record(spoof.error?.code === "42501", "demo counter cannot send as customer", spoof.error?.code ?? "inserted!");
    const foreignReply = await other.client
      .from("messages")
      .insert({ restaurant_id: demoId, visit_id: visitId, sender: "staff", body: "x" });
    record(foreignReply.error?.code === "42501", "second owner cannot reply in a demo visit", foreignReply.error?.code ?? "inserted!");
    const directRequest = await counter.client
      .from("service_requests")
      .insert({ restaurant_id: demoId, visit_id: visitId, table_id: canary.tables, type: "waiter" });
    record(directRequest.error?.code === "42501", "demo counter cannot create service requests", directRequest.error?.code ?? "inserted!");

    const seen = await counter.client
      .from("service_requests")
      .update({ status: "seen", seen_at: new Date().toISOString() })
      .eq("id", String(firstRow.id))
      .eq("status", "open")
      .select("id");
    record(!seen.error && seen.data?.length === 1, "demo counter can mark a demo request seen", seen.error?.code ?? "");

    // Close the visit; then nothing may be added to it any more.
    const closed = await counter.client.rpc("close_visit", { p_visit_id: visitId, p_cancel_order_ids: [] });
    record(!closed.error, "demo counter closes the chat-only visit (no orders)", closed.error?.message ?? "");
    const lateReply = await counter.client
      .from("messages")
      .insert({ restaurant_id: demoId, visit_id: visitId, sender: "staff", body: "Too late" });
    record(lateReply.error?.message === "visit_not_open", "a staff reply to a closed visit is refused", lateReply.error?.message ?? "inserted!");
    const lateAdmin = await admin
      .from("messages")
      .insert({ restaurant_id: demoId, visit_id: visitId, sender: "customer", body: "Too late" });
    const lateRequest = await admin
      .from("service_requests")
      .insert({ restaurant_id: demoId, visit_id: visitId, table_id: canary.tables, type: "waiter" });
    record(
      lateAdmin.error?.message === "visit_not_open" && lateRequest.error?.message === "visit_not_open",
      "even the service role cannot add a message or request to a closed visit",
      `${lateAdmin.error?.message ?? "inserted!"} / ${lateRequest.error?.message ?? "inserted!"}`,
    );
    const lateCustomer = await admin.rpc("customer_send_message", sendArgs);
    const lateVisit = String((lateCustomer.data as Row | null)?.visit_id);
    record(
      !lateCustomer.error && lateVisit !== visitId,
      "a customer message after the close goes into a new visit",
      lateCustomer.error?.message ?? "",
    );
    const lateClose = await counter.client.rpc("close_visit", { p_visit_id: lateVisit, p_cancel_order_ids: [] });
    record(!lateClose.error, "the new visit can be closed again", lateClose.error?.message ?? "");
  }

  // --- 10. Insights (Phase 5B): owner of the restaurant only --------------------------
  console.log("\n10. Insights functions");
  {
    const to = new Date().toISOString().slice(0, 10);
    const from = new Date(Date.now() - 1800 * 86_400_000).toISOString().slice(0, 10);
    const range = { p_from: from, p_to: to };
    const filters = { ...range, p_status: null, p_item: null, p_ref_kind: null, p_ref_no: null };
    const demoBill = must(
      await admin.from("orders").select("visit_id").eq("restaurant_id", demoId).limit(1).maybeSingle(),
      "Read a demo bill",
    ) as Row | null;
    const billId = String(demoBill?.visit_id);
    const calls: [string, Row][] = [
      ["insights_summary", range],
      ["insights_report", { ...range, p_group: "month" }],
      ["insights_bills", { ...filters, p_sort: "time_desc", p_page: 1, p_page_size: 20 }],
      ["insights_bill", { p_visit_id: billId }],
      ["insights_export", filters],
      ["insights_bill_rows", range],
      ["insights_filtered_bills", filters],
      ["insights_scope", {}],
    ];

    for (const [who, client] of [
      ["anon", anon],
      ["demo counter", counter.client],
    ] as const) {
      for (const [fn, args] of calls) {
        const { error } = await client.rpc(fn, args);
        record(error?.code === "42501", `${who} cannot call ${fn}`, error?.code ?? "called!");
      }
    }

    const ownerSummary = await owner.client.rpc("insights_summary", range);
    const ownerBill = await owner.client.rpc("insights_bill", { p_visit_id: billId });
    record(
      !ownerSummary.error && Number((ownerSummary.data as Row).orders) > 0 && (ownerBill.data as Row | null)?.visit_id === billId,
      "demo owner sees demo sales and can open a demo bill",
      ownerSummary.error?.message ?? ownerBill.error?.message ?? "",
    );

    const otherSummary = await other.client.rpc("insights_summary", range);
    const otherBills = await other.client.rpc("insights_bills", { ...filters, p_sort: "time_desc", p_page: 1, p_page_size: 100 });
    const otherBill = await other.client.rpc("insights_bill", { p_visit_id: billId });
    const otherExport = await other.client.rpc("insights_export", filters);
    const otherReport = await other.client.rpc("insights_report", { ...range, p_group: "month" });
    const otherItems = ((otherReport.data as Row | null)?.items ?? []) as Row[];
    record(
      !otherSummary.error &&
        Number((otherSummary.data as Row).sales) === 0 &&
        Number((otherSummary.data as Row).orders) === 0 &&
        Number((otherBills.data as Row).total) === 0 &&
        otherBill.data === null &&
        (otherExport.data as Row[]).length === 0 &&
        otherItems.length === 0,
      "second owner sees none of the demo restaurant's sales, bills, lines or items",
      otherSummary.error?.message ?? "",
    );

    // Switching Insights off (on the temporary restaurant) makes every call refuse.
    must(await admin.from("restaurants").update({ settings: { insights_enabled: false } }).eq("id", otherId), "Switch off");
    const off = await other.client.rpc("insights_summary", range);
    record(off.error?.message === "insights_disabled", "Insights switched off: the functions refuse", off.error?.message ?? "answered!");

    for (const [who, client] of [
      ["anon", anon],
      ["demo counter", counter.client],
      ["demo owner", owner.client],
    ] as const) {
      const { data, error } = await client.from("reference_counters").select("*");
      record(error !== null || (data ?? []).length === 0, `${who} cannot read reference_counters`, error?.code ?? `${(data ?? []).length} rows`);
    }
  }
}

async function runCleanup() {
  let ok = true;
  for (const step of cleanup.reverse()) {
    try {
      const result = (await step()) as { error?: { message: string } | null } | undefined;
      if (result?.error) {
        ok = false;
        console.error(`Cleanup step failed: ${result.error.message}`);
      }
    } catch (error) {
      ok = false;
      console.error(`Cleanup step failed: ${error instanceof Error ? error.message : error}`);
    }
  }
  console.log(ok ? "\nCleanup done: all temporary rows, users and files removed." : "\nCleanup had errors (see above).");
  return ok;
}

main()
  .catch((error: unknown) => {
    failures++;
    console.error(`ERROR  ${error instanceof Error ? error.message : error}`);
  })
  .then(runCleanup)
  .then((cleanOk) => {
    console.log(failures === 0 ? "\nAll RLS checks passed." : `\n${failures} check(s) FAILED.`);
    process.exit(failures === 0 && cleanOk ? 0 : 1);
  });
