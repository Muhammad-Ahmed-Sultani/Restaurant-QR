// Sample sales history for pitch demos (SRS A-06).
//   npm run seed:history            about 90 days of closed bills for the demo restaurant
//   npm run seed:history -- --remove delete every sample record (and nothing else)
//
// Every row it writes has is_sample = true (visits and orders; order lines go
// with their order). Running it again while sample data exists adds nothing.
// Bills are created already closed with served, cancelled or rejected orders,
// so the counter never shows them and no counter sound plays. Real data is
// never read for changes, updated or deleted.
//
// Shape of the data: lunch and dinner peaks, some orders after midnight,
// busier Fridays and weekends, a slow upward trend, a few cancelled or
// rejected orders, item popularity that differs per item (one item never
// sells, so "slowest sellers" has something to show).
import { randomUUID } from "node:crypto";
import type { TablesInsert } from "@/lib/database.types";
import { addDays, businessDate, isoWeekday } from "@/lib/insights";
import { parseSettings } from "@/lib/settings";
import { createScriptAdminClient, type ScriptClient } from "./lib/admin-client";

const DAYS = 90;
const BATCH = 500;
const DEMO_SLUG = "demo";

// Bills per business day by ISO weekday (Mon..Sun) before randomness and trend.
const BILLS_PER_DAY = [24, 22, 24, 27, 34, 44, 40];
// Local start hour of a bill -> weight. 0 = after midnight (same business day).
const HOUR_WEIGHTS: [number, number][] = [
  [12, 0.6], [13, 1.7], [14, 1.5], [15, 0.7], [16, 0.4], [17, 0.5], [18, 0.8],
  [19, 1.4], [20, 2.1], [21, 1.9], [22, 1.2], [23, 0.6], [0, 0.25],
];
// Popularity weights handed out to the menu items in a shuffled order.
const POPULARITY = [3.2, 2.6, 2.1, 1.7, 1.4, 1.1, 0.9, 0.7, 0.5, 0.35, 0.2, 0.12];

type Rng = () => number;

// Small seeded generator (mulberry32): same seed, same history.
function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeighted<T>(rng: Rng, items: T[], weight: (item: T) => number): T {
  const total = items.reduce((sum, item) => sum + weight(item), 0);
  let roll = rng() * total;
  for (const item of items) {
    roll -= weight(item);
    if (roll < 0) return item;
  }
  return items[items.length - 1];
}

const between = (rng: Rng, min: number, max: number) => min + rng() * (max - min);

// The UTC instant of a wall-clock time in a time zone (two passes handle any
// offset, including daylight-saving changes).
function zonedToUtc(date: string, hour: number, minute: number, timeZone: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const wall = Date.UTC(y, m - 1, d, hour, minute);
  let guess = wall;
  for (let i = 0; i < 2; i++) {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).formatToParts(new Date(guess));
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const shown = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"));
    guess += wall - shown;
  }
  return new Date(guess);
}

function check<T>(result: { data: T; error: { message: string } | null }, what: string): T {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data;
}

async function demoRestaurant(admin: ScriptClient) {
  const restaurant = check(
    await admin.from("restaurants").select("id, name, settings").eq("slug", DEMO_SLUG).maybeSingle(),
    "Read demo restaurant",
  );
  if (!restaurant) throw new Error('Demo restaurant not found. Run "npm run seed" first.');
  return restaurant;
}

async function countSample(admin: ScriptClient, restaurantId: string) {
  const count = async (table: "visits" | "orders") => {
    const { count: n, error } = await admin
      .from(table)
      .select("id", { count: "exact", head: true })
      .eq("restaurant_id", restaurantId)
      .eq("is_sample", true);
    if (error) throw new Error(`Count sample ${table}: ${error.message}`);
    return n ?? 0;
  };
  return { visits: await count("visits"), orders: await count("orders") };
}

async function remove(admin: ScriptClient, restaurantId: string) {
  const before = await countSample(admin, restaurantId);
  // Order lines are deleted with their orders (on delete cascade).
  check(await admin.from("orders").delete().eq("restaurant_id", restaurantId).eq("is_sample", true), "Delete sample orders");
  check(await admin.from("visits").delete().eq("restaurant_id", restaurantId).eq("is_sample", true), "Delete sample bills");
  const after = await countSample(admin, restaurantId);
  console.log(`Removed ${before.visits} sample bills and ${before.orders} sample orders (left: ${after.visits} / ${after.orders}).`);
}

async function insertInBatches<T>(admin: ScriptClient, table: "visits" | "orders" | "order_items", rows: T[]) {
  for (let i = 0; i < rows.length; i += BATCH) {
    // ref_no is set by the database trigger, so the rows leave it out.
    const batch = rows.slice(i, i + BATCH) as never;
    check(await admin.from(table).insert(batch), `Insert ${table}`);
  }
}

async function create(admin: ScriptClient, restaurant: { id: string; settings: unknown }) {
  const settings = parseSettings(restaurant.settings);
  const { timezone: timeZone, business_day_start_hour: startHour } = settings;

  const tables = check(
    await admin.from("tables").select("id").eq("restaurant_id", restaurant.id).eq("is_active", true).order("label"),
    "Read tables",
  ) ?? [];
  const menu = check(
    await admin
      .from("menu_items")
      .select("id, name, price")
      .eq("restaurant_id", restaurant.id)
      .eq("is_available", true)
      .order("name"),
    "Read menu",
  ) ?? [];
  if (tables.length === 0 || menu.length < 2) throw new Error("The demo restaurant needs active tables and a menu. Run npm run seed.");

  const rng = seeded(20261127);
  // Shuffle popularity across the menu; the least popular item never sells.
  const shuffled = [...menu].sort(() => rng() - 0.5);
  const weights = new Map(shuffled.map((item, i) => [item.id, i === shuffled.length - 1 ? 0 : POPULARITY[i % POPULARITY.length]]));
  const sellable = menu.filter((item) => (weights.get(item.id) ?? 0) > 0);

  const now = new Date();
  const today = businessDate(now, timeZone, startHour);
  const cutoff = now.getTime() - 20 * 60_000; // today's bills only up to 20 minutes ago

  type Visit = Omit<TablesInsert<"visits">, "ref_no"> & { id: string };
  type Order = Omit<TablesInsert<"orders">, "ref_no"> & { id: string };
  const visits: Visit[] = [];
  const orders: Order[] = [];
  const lines: TablesInsert<"order_items">[] = [];

  for (let back = DAYS - 1; back >= 0; back--) {
    const day = addDays(today, -back);
    const trend = 0.85 + 0.3 * ((DAYS - 1 - back) / (DAYS - 1));
    const target = Math.round(BILLS_PER_DAY[isoWeekday(day) - 1] * trend * between(rng, 0.8, 1.2));

    for (let b = 0; b < target; b++) {
      const [hour] = pickWeighted(rng, HOUR_WEIGHTS, ([, w]) => w);
      // Hours before the day start belong to the next calendar date.
      const calendarDate = hour < startHour ? addDays(day, 1) : day;
      let at = zonedToUtc(calendarDate, hour, Math.floor(rng() * 60), timeZone).getTime() + Math.floor(rng() * 60) * 1000;
      if (at > cutoff) continue;

      const visitId = randomUUID();
      const table = tables[Math.floor(rng() * tables.length)];
      const orderCount = rng() < 0.65 ? 1 : rng() < 0.8 ? 2 : 3;
      const openedAt = new Date(at - Math.floor(between(rng, 0, 120)) * 1000);
      let lastAt = at;

      for (let o = 0; o < orderCount; o++) {
        if (o > 0) at += Math.floor(between(rng, 10, 40)) * 60_000;
        if (at > cutoff) break;
        lastAt = at;
        const roll = rng();
        const status = roll < 0.035 ? "cancelled" : roll < 0.06 ? "rejected" : "served";
        const orderId = randomUUID();
        const created = new Date(at).toISOString();

        const chosen = new Map<string, number>();
        const lineCount = 1 + Math.floor(rng() * (o === 0 ? 4 : 2));
        for (let l = 0; l < lineCount; l++) {
          const item = pickWeighted(rng, sellable, (i) => weights.get(i.id) ?? 0);
          const quantity = rng() < 0.7 ? 1 : rng() < 0.85 ? 2 : 3;
          chosen.set(item.id, (chosen.get(item.id) ?? 0) + quantity);
        }
        let total = 0;
        for (const [itemId, quantity] of chosen) {
          const item = menu.find((m) => m.id === itemId)!;
          total += Number(item.price) * quantity;
          lines.push({
            restaurant_id: restaurant.id,
            order_id: orderId,
            menu_item_id: item.id,
            name_snapshot: item.name,
            price_snapshot: Number(item.price),
            quantity,
            created_at: created,
          });
        }

        const acceptedAt = at + Math.floor(between(rng, 1, 4)) * 60_000;
        const readyAt = acceptedAt + [15, 20, 30][Math.floor(rng() * 3)] * 60_000;
        orders.push({
          id: orderId,
          restaurant_id: restaurant.id,
          visit_id: visitId,
          table_id: table.id,
          status,
          total,
          is_sample: true,
          created_at: created,
          accepted_at: status === "rejected" ? null : new Date(acceptedAt).toISOString(),
          ready_at: status === "rejected" ? null : new Date(readyAt).toISOString(),
          served_at: status === "served" ? new Date(readyAt + Math.floor(between(rng, -4, 6)) * 60_000).toISOString() : null,
          cancelled_by: status === "cancelled" ? "staff" : null,
        });
      }

      visits.push({
        id: visitId,
        restaurant_id: restaurant.id,
        table_id: table.id,
        status: "closed",
        is_sample: true,
        opened_at: openedAt.toISOString(),
        closed_at: new Date(lastAt + Math.floor(between(rng, 35, 80)) * 60_000).toISOString(),
        created_at: openedAt.toISOString(),
      });
    }
  }

  // Oldest first, so reference numbers follow time.
  visits.sort((a, b) => String(a.opened_at).localeCompare(String(b.opened_at)));
  orders.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));

  try {
    await insertInBatches(admin, "visits", visits);
    await insertInBatches(admin, "orders", orders);
    await insertInBatches(admin, "order_items", lines);
  } catch (error) {
    console.error("Insert failed; removing the partial sample data.");
    await remove(admin, restaurant.id);
    throw error;
  }
  console.log(
    `Created ${visits.length} sample bills, ${orders.length} orders and ${lines.length} order lines ` +
      `for ${addDays(today, -(DAYS - 1))} to ${today} (${timeZone}, days start at ${startHour}:00).`,
  );
}

async function main() {
  const admin = createScriptAdminClient();
  const restaurant = await demoRestaurant(admin);

  if (process.argv.includes("--remove")) {
    await remove(admin, restaurant.id);
    return;
  }

  const existing = await countSample(admin, restaurant.id);
  if (existing.visits > 0 || existing.orders > 0) {
    console.log(
      `Sample history already exists (${existing.visits} bills, ${existing.orders} orders). Nothing added. ` +
        "Run npm run seed:history -- --remove first to create it again.",
    );
    return;
  }
  await create(admin, restaurant);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
