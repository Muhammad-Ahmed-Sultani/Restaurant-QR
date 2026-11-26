// Checks the Insights numbers (SRS A-06) against an independent calculation.
//   npm run verify:insights     (run npm run seed first)
//
// 1. Reads every bill, order and order line of the demo restaurant with the
//    service role (paged, so nothing is cut off) and recomputes sales, bills,
//    orders, item quantities, cancelled/rejected and the hour chart in
//    TypeScript, with its own business-date rule (Intl, not SQL). Then signs
//    in as the demo owner and compares with insights_summary, insights_report,
//    insights_bills and insights_export for Today, Yesterday, This week, This
//    month and two custom ranges.
// 2. Business-day boundaries: creates a temporary table with bills at 00:30,
//    04:59:59, exactly 05:00 and a bill that runs past midnight (on a date in
//    2020, far from any real data), checks which date each lands on, then
//    deletes everything it created.
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { addDays, businessDate, isoWeekday, presetRange, type DateRange } from "@/lib/insights";
import { parseSettings } from "@/lib/settings";
import { generateQrToken } from "@/lib/tokens";
import { createScriptAdminClient } from "./lib/admin-client";
import { requireEnv } from "./lib/env";

type Row = Record<string, unknown>;
const admin = createScriptAdminClient();
let failures = 0;
function record(pass: boolean, name: string, detail = "") {
  if (!pass) failures++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}
const cents = (v: number) => Math.round(v * 100);

async function signInOwner() {
  const client = createClient<Database>(requireEnv("NEXT_PUBLIC_SUPABASE_URL"), requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY"), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await client.auth.signInWithPassword({ email: "owner@demo.test", password: requireEnv("DEMO_STAFF_PASSWORD") });
  if (error) throw new Error(`Owner sign-in failed: ${error.message}`);
  return client;
}
type Owner = Awaited<ReturnType<typeof signInOwner>>;

async function rpc(owner: Owner, fn: string, args: Row) {
  const { data, error } = await owner.rpc(fn as "insights_summary", args as never);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data as unknown as Row & Row[];
}

// Every row of a table for the restaurant, 1000 at a time.
async function all(table: "visits" | "orders" | "order_items", columns: string, restaurantId: string) {
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin
      .from(table)
      .select(columns)
      .eq("restaurant_id", restaurantId)
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(`Read ${table}: ${error.message}`);
    rows.push(...((data ?? []) as unknown as Row[]));
    if ((data ?? []).length < 1000) return rows;
  }
}

type Independent = ReturnType<typeof compute>;

// The independent calculation.
function compute(
  range: DateRange,
  orders: Row[],
  linesByOrder: Map<string, Row[]>,
  timeZone: string,
  startHour: number,
) {
  const byVisit = new Map<string, Row[]>();
  for (const o of orders) byVisit.set(String(o.visit_id), [...(byVisit.get(String(o.visit_id)) ?? []), o]);

  const result = {
    salesCents: 0,
    bills: 0,
    allBills: 0,
    orders: 0,
    items: 0,
    cancelled: 0,
    cancelledCents: 0,
    rejected: 0,
    rejectedCents: 0,
    open: 0,
    itemQty: new Map<string, number>(),
    itemCents: new Map<string, number>(),
    hours: new Array<number>(24).fill(0),
    lineCount: 0,
  };
  const value = (o: Row) =>
    (linesByOrder.get(String(o.id)) ?? []).reduce((sum, l) => sum + cents(Number(l.price_snapshot)) * Number(l.quantity), 0);

  for (const visitOrders of byVisit.values()) {
    const first = visitOrders.reduce((a, b) => (Date.parse(String(a.created_at)) <= Date.parse(String(b.created_at)) ? a : b));
    const day = businessDate(new Date(String(first.created_at)), timeZone, startHour);
    if (day < range.from || day > range.to) continue;
    result.allBills++;
    let served = 0;
    for (const o of visitOrders) {
      result.lineCount += (linesByOrder.get(String(o.id)) ?? []).length;
      if (o.status === "served") {
        served++;
        result.orders++;
        result.salesCents += value(o);
        const local = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hourCycle: "h23" }).format(new Date(String(o.created_at)));
        result.hours[Number(local) % 24]++;
        for (const l of linesByOrder.get(String(o.id)) ?? []) {
          const key = l.menu_item_id ? String(l.menu_item_id) : `gone:${l.name_snapshot}`;
          result.items += Number(l.quantity);
          result.itemQty.set(key, (result.itemQty.get(key) ?? 0) + Number(l.quantity));
          result.itemCents.set(key, (result.itemCents.get(key) ?? 0) + cents(Number(l.price_snapshot)) * Number(l.quantity));
        }
      } else if (o.status === "cancelled") {
        result.cancelled++;
        result.cancelledCents += value(o);
      } else if (o.status === "rejected") {
        result.rejected++;
        result.rejectedCents += value(o);
      } else {
        result.open++;
      }
    }
    if (served > 0) result.bills++;
  }
  return result;
}

async function compare(owner: Owner, name: string, range: DateRange, expected: Independent) {
  const args = { p_from: range.from, p_to: range.to };
  const summary = await rpc(owner, "insights_summary", args);
  const report = await rpc(owner, "insights_report", { ...args, p_group: "day" });
  const bills = await rpc(owner, "insights_bills", {
    ...args, p_status: null, p_item: null, p_ref_kind: null, p_ref_no: null, p_sort: "time_desc", p_page: 1, p_page_size: 20,
  });
  const lines = (await rpc(owner, "insights_export", {
    ...args, p_status: null, p_item: null, p_ref_kind: null, p_ref_no: null,
  })) as unknown as Row[];

  const got = {
    sales: cents(Number(summary.sales)),
    bills: Number(summary.bills),
    orders: Number(summary.orders),
    items: Number(summary.items),
    cancelled: `${summary.cancelled_orders}/${cents(Number(summary.cancelled_value))}`,
    rejected: `${summary.rejected_orders}/${cents(Number(summary.rejected_value))}`,
    open: Number(summary.open_orders),
  };
  const want = {
    sales: expected.salesCents,
    bills: expected.bills,
    orders: expected.orders,
    items: expected.items,
    cancelled: `${expected.cancelled}/${expected.cancelledCents}`,
    rejected: `${expected.rejected}/${expected.rejectedCents}`,
    open: expected.open,
  };
  const same = JSON.stringify(got) === JSON.stringify(want);
  record(
    same,
    `${name} ${range.from}..${range.to}: sales, bills, orders, items, cancelled, rejected`,
    same ? `sales ${(got.sales / 100).toLocaleString("en-US")}, ${got.bills} bills, ${got.orders} orders, ${got.items} items` : `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`,
  );

  const items = report.items as Row[];
  const itemMismatch = items.filter(
    (i) =>
      Number(i.quantity) !== (expected.itemQty.get(String(i.key)) ?? 0) ||
      cents(Number(i.sales)) !== (expected.itemCents.get(String(i.key)) ?? 0),
  );
  const missing = [...expected.itemQty.keys()].filter((k) => !items.some((i) => i.key === k));
  record(itemMismatch.length === 0 && missing.length === 0, `${name}: quantity and sales of every item`, `${items.length} items`);

  const seriesSales = (report.series as Row[]).reduce((s, b) => s + cents(Number(b.sales)), 0);
  const weekdaySales = (report.weekdays as Row[]).reduce((s, b) => s + cents(Number(b.sales)), 0);
  const hours = (report.hours as Row[]).map((h) => Number(h.orders));
  record(
    seriesSales === expected.salesCents && weekdaySales === expected.salesCents && JSON.stringify(hours) === JSON.stringify(expected.hours),
    `${name}: sales chart, weekday chart and hour chart add up`,
  );

  const csvServed = lines.filter((l) => l.order_status === "served").reduce((s, l) => s + cents(Number(l.line_total)), 0);
  record(
    Number(bills.total) === expected.allBills && cents(Number(bills.sales)) === expected.salesCents &&
      lines.length === expected.lineCount && csvServed === expected.salesCents,
    `${name}: bills list and CSV lines (all bills, all lines, served total)`,
    `${bills.total} bills, ${lines.length} lines`,
  );
}

async function boundaries(owner: Owner, restaurantId: string, timeZone: string, startHour: number) {
  console.log("\nBusiness-day boundaries (temporary records)");
  if (timeZone !== "Asia/Karachi" || startHour !== 5) {
    console.log(`SKIP  boundary checks assume Asia/Karachi and 5 am (restaurant uses ${timeZone}, ${startHour})`);
    return;
  }
  const run = randomBytes(3).toString("hex");
  const { data: table, error } = await admin
    .from("tables")
    .insert({ restaurant_id: restaurantId, label: `INS-${run}`, qr_token: generateQrToken(), is_active: false })
    .select("id")
    .single();
  if (error || !table) throw new Error(`Create temporary table: ${error?.message}`);
  const visitIds: string[] = [];
  try {
    // Karachi is UTC+5 all year. Dates in March 2020: no real data there.
    const cases: { name: string; orders: string[]; date: string }[] = [
      { name: "00:30", orders: ["2020-03-10T00:30:00+05:00"], date: "2020-03-09" },
      { name: "04:59:59", orders: ["2020-03-10T04:59:59+05:00"], date: "2020-03-09" },
      { name: "exactly 05:00", orders: ["2020-03-10T05:00:00+05:00"], date: "2020-03-10" },
      { name: "23:50 bill with a 00:20 second order", orders: ["2020-03-10T23:50:00+05:00", "2020-03-11T00:20:00+05:00"], date: "2020-03-10" },
    ];
    const refs = new Map<string, number>();
    for (const c of cases) {
      const visit = await admin
        .from("visits")
        .insert({ restaurant_id: restaurantId, table_id: table.id, status: "closed", opened_at: c.orders[0], closed_at: c.orders[0] } as never)
        .select("id, ref_no")
        .single();
      if (visit.error) throw new Error(visit.error.message);
      visitIds.push(visit.data.id);
      refs.set(c.name, visit.data.ref_no);
      for (const at of c.orders) {
        const order = await admin
          .from("orders")
          .insert({ restaurant_id: restaurantId, visit_id: visit.data.id, table_id: table.id, status: "served", total: 100, created_at: at } as never)
          .select("id")
          .single();
        if (order.error) throw new Error(order.error.message);
        const line = await admin.from("order_items").insert({
          restaurant_id: restaurantId, order_id: order.data.id, name_snapshot: `Test ${run}`, price_snapshot: 100, quantity: 1, created_at: at,
        });
        if (line.error) throw new Error(line.error.message);
      }
    }
    const listed = async (day: string) => {
      const page = await rpc(owner, "insights_bills", {
        p_from: day, p_to: day, p_status: null, p_item: null, p_ref_kind: null, p_ref_no: null, p_sort: "time_asc", p_page: 1, p_page_size: 100,
      });
      return (page.rows as Row[]).map((r) => Number(r.ref_no));
    };
    const byDate = new Map<string, number[]>();
    for (const day of ["2020-03-09", "2020-03-10", "2020-03-11"]) byDate.set(day, await listed(day));
    for (const c of cases) {
      const landed = [...byDate].filter(([, list]) => list.includes(refs.get(c.name)!)).map(([day]) => day);
      record(landed.length === 1 && landed[0] === c.date, `bill at ${c.name} counts on ${c.date}`, `landed on ${landed.join(", ") || "none"}`);
    }
    const day10 = await rpc(owner, "insights_summary", { p_from: "2020-03-10", p_to: "2020-03-10" });
    const report10 = await rpc(owner, "insights_report", { p_from: "2020-03-10", p_to: "2020-03-10", p_group: "day" });
    const hours = (report10.hours as Row[]).filter((h) => Number(h.orders) > 0).map((h) => Number(h.hour));
    record(
      Number(day10.bills) === 2 && Number(day10.orders) === 3 && Number(day10.sales) === 300,
      "the bill past midnight keeps both orders on its first order's date",
      `${day10.bills} bills, ${day10.orders} orders, sales ${day10.sales}`,
    );
    record(JSON.stringify(hours) === JSON.stringify([0, 5, 23]), "hour chart uses each order's own local hour", `hours ${hours.join(", ")}`);
  } finally {
    if (visitIds.length) {
      await admin.from("orders").delete().in("visit_id", visitIds);
      await admin.from("visits").delete().in("id", visitIds);
    }
    const removed = await admin.from("tables").delete().eq("id", table.id);
    const { count } = await admin.from("visits").select("id", { count: "exact", head: true }).eq("table_id", table.id);
    record(!removed.error && (count ?? 0) === 0, "temporary boundary records removed");
  }
}

async function main() {
  const restaurant = (await admin.from("restaurants").select("id, settings").eq("slug", "demo").single()).data;
  if (!restaurant) throw new Error('Demo restaurant not found. Run "npm run seed" first.');
  const { timezone: timeZone, business_day_start_hour: startHour } = parseSettings(restaurant.settings);
  const owner = await signInOwner();

  const [orders, lines] = await Promise.all([
    all("orders", "id, visit_id, status, created_at", restaurant.id),
    all("order_items", "order_id, menu_item_id, name_snapshot, price_snapshot, quantity", restaurant.id),
  ]);
  const linesByOrder = new Map<string, Row[]>();
  for (const l of lines) linesByOrder.set(String(l.order_id), [...(linesByOrder.get(String(l.order_id)) ?? []), l]);
  console.log(`Read ${orders.length} orders and ${lines.length} order lines (${timeZone}, days start at ${startHour}:00).\n`);

  const today = businessDate(new Date(), timeZone, startHour);
  const ranges: [string, DateRange][] = [
    ["Today", presetRange("today", today)],
    ["Yesterday", presetRange("yesterday", today)],
    ["This week", presetRange("week", today)],
    ["This month", presetRange("month", today)],
    ["Custom 60 days", { from: addDays(today, -59), to: today }],
    ["Custom weekend", { from: addDays(today, -(isoWeekday(today) + 1)), to: addDays(today, -isoWeekday(today)) }],
  ];
  for (const [name, range] of ranges) {
    await compare(owner, name, range, compute(range, orders, linesByOrder, timeZone, startHour));
  }

  await boundaries(owner, restaurant.id, timeZone, startHour);
  await owner.auth.signOut({ scope: "local" });
}

main()
  .catch((error: unknown) => {
    failures++;
    console.error(`ERROR  ${error instanceof Error ? error.message : error}`);
  })
  .then(() => {
    console.log(failures === 0 ? "\nAll Insights checks passed." : `\n${failures} check(s) FAILED.`);
    process.exit(failures === 0 ? 0 : 1);
  });
