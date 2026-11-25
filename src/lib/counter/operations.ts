// Counter reads and writes (SRS 9.2, K-03 ... K-06). Every function takes the
// logged-in STAFF client, so RLS limits it to the staff member's restaurant.
// Every status change is one conditional UPDATE ("... where status = expected"):
// if another screen or the customer changed the order first, it matches 0 rows
// and the caller gets a "conflict" with the order's current state.
//
// Used by src/app/counter/actions.ts and by scripts/race-test.ts, so no
// "server-only" import and no Next.js APIs here.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { bumpedReadyAt, readyAtFor } from "@/lib/counter-board";
import type { OrderStatus } from "@/lib/order-status";
import { parseSettings } from "@/lib/settings";
import type { CounterOrder, CounterResult, CounterState } from "./types";

type Client = SupabaseClient<Database>;

/** Success also carries the table's QR token, for the customer "refresh" broadcast. */
export type OperationResult = (CounterResult & { ok: false }) | { ok: true; token: string | null; ready_at?: string; cancelled?: number };

const GENERIC = "Something went wrong. Please try again.";
const conflict = (error: string): OperationResult => ({ ok: false, code: "conflict", error });

const ORDER_COLUMNS =
  "id, visit_id, table_id, status, note, total, created_at, accepted_at, ready_at, served_at, cancelled_by, table:tables(label), order_items(id, name_snapshot, price_snapshot, quantity, created_at)";

type OrderRow = {
  id: string;
  visit_id: string;
  table_id: string;
  status: string;
  note: string | null;
  total: number;
  created_at: string;
  accepted_at: string | null;
  ready_at: string | null;
  served_at: string | null;
  cancelled_by: string | null;
  table: { label: string } | null;
  order_items: { id: string; name_snapshot: string; price_snapshot: number; quantity: number }[];
};

function toCounterOrder(row: OrderRow): CounterOrder {
  return {
    id: row.id,
    visit_id: row.visit_id,
    table_id: row.table_id,
    table_label: row.table?.label ?? "?",
    status: row.status as OrderStatus,
    note: row.note,
    total: Number(row.total),
    created_at: row.created_at,
    accepted_at: row.accepted_at,
    ready_at: row.ready_at,
    served_at: row.served_at,
    cancelled_by: row.cancelled_by === "customer" || row.cancelled_by === "staff" ? row.cancelled_by : null,
    items: row.order_items.map((i) => ({
      id: i.id,
      name: i.name_snapshot,
      price: Number(i.price_snapshot),
      quantity: i.quantity,
    })),
  };
}

// The whole dashboard in three reads. `now` is the server clock for countdowns.
export async function loadCounterState(client: Client, restaurantId: string, now: Date): Promise<CounterState> {
  const [restaurant, visits] = await Promise.all([
    client
      .from("restaurants")
      .select("id, name, logo_url, primary_color, currency_symbol, settings")
      .eq("id", restaurantId)
      .single(),
    client
      .from("visits")
      .select("id, table_id, opened_at, table:tables(label)")
      .eq("restaurant_id", restaurantId)
      .eq("status", "open")
      .order("opened_at"),
  ]);
  if (restaurant.error || visits.error) throw new Error("Could not read the counter state.");

  // Every order of an open visit, plus anything still unserved anywhere.
  const visitIds = visits.data.map((v) => v.id);
  const filter = ["status.in.(pending,accepted)", ...(visitIds.length ? [`visit_id.in.(${visitIds.join(",")})`] : [])];
  const orders = await client
    .from("orders")
    .select(ORDER_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .or(filter.join(","))
    .order("created_at")
    .order("created_at", { referencedTable: "order_items" });
  if (orders.error) throw new Error("Could not read the orders.");

  const { settings, ...brand } = restaurant.data;
  return {
    restaurant: brand,
    wait_time_presets: parseSettings(settings).wait_time_presets,
    visits: visits.data.map((v) => ({
      id: v.id,
      table_id: v.table_id,
      table_label: v.table?.label ?? "?",
      opened_at: v.opened_at,
    })),
    orders: (orders.data as unknown as OrderRow[]).map(toCounterOrder),
    server_now: now.toISOString(),
  };
}

type Patch = Database["public"]["Tables"]["orders"]["Update"];

// One conditional update. On 0 rows, explain what the order looks like now.
async function transition(
  client: Client,
  orderId: string,
  expected: OrderStatus,
  patch: Patch,
  extra?: { readyAt?: string },
): Promise<OperationResult> {
  let query = client.from("orders").update(patch).eq("id", orderId).eq("status", expected);
  if (extra?.readyAt) query = query.eq("ready_at", extra.readyAt);
  const { data, error } = await query.select("ready_at, table:tables(qr_token)");
  if (error) return { ok: false, code: "error", error: GENERIC };
  const row = data[0];
  if (row) return { ok: true, token: row.table?.qr_token ?? null, ready_at: row.ready_at ?? undefined };

  const { data: current } = await client
    .from("orders")
    .select("status, cancelled_by, ready_at, table:tables(label)")
    .eq("id", orderId)
    .maybeSingle();
  if (!current) return conflict("This order no longer exists.");
  const table = current.table?.label ? `Table ${current.table.label}` : "This table";
  if (current.status === "cancelled") {
    return conflict(
      current.cancelled_by === "customer" ? `${table} cancelled this order.` : `${table}'s order was already cancelled.`,
    );
  }
  if (current.status === expected && extra?.readyAt) {
    return conflict(`${table}'s time was already changed. Showing the new time.`);
  }
  return conflict(`${table}'s order is already ${current.status}.`);
}

export function acceptOrder(client: Client, orderId: string, minutes: number, now: Date) {
  return transition(client, orderId, "pending", {
    status: "accepted",
    accepted_at: now.toISOString(),
    ready_at: readyAtFor(now, minutes).toISOString(),
  });
}

// +5 min: only if ready_at is still exactly what the screen showed, so a double
// tap or a second screen adds five minutes once, never twice.
export function bumpOrder(client: Client, orderId: string, shownReadyAt: string) {
  return transition(
    client,
    orderId,
    "accepted",
    { ready_at: bumpedReadyAt(shownReadyAt).toISOString() },
    { readyAt: shownReadyAt },
  );
}

export function serveOrder(client: Client, orderId: string, now: Date) {
  return transition(client, orderId, "accepted", { status: "served", served_at: now.toISOString() });
}

export function rejectOrder(client: Client, orderId: string) {
  return transition(client, orderId, "pending", { status: "rejected" });
}

export function cancelOrder(client: Client, orderId: string, expected: "pending" | "accepted") {
  return transition(client, orderId, expected, { status: "cancelled", cancelled_by: "staff" });
}

const parseOpenOrders = (detail: string | undefined) => {
  try {
    const parsed: unknown = JSON.parse(detail ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (o): o is { id: string; status: OrderStatus } =>
        typeof o === "object" && o !== null && typeof o.id === "string" && typeof o.status === "string",
    );
  } catch {
    return [];
  }
};

// Close table (SRS 8) through close_visit(): one transaction with the visit
// row locked. Without confirmation, unserved orders make it refuse.
export async function closeVisit(client: Client, visitId: string, cancelOpen: boolean): Promise<OperationResult> {
  const { data, error } = await client.rpc("close_visit", { p_visit_id: visitId, p_cancel_open: cancelOpen });
  if (error) {
    if (error.message === "open_orders") {
      return {
        ok: false,
        code: "open_orders",
        error: "This table still has orders that are not served.",
        open_orders: parseOpenOrders(error.details),
      };
    }
    if (error.message === "visit_not_open") return conflict("This table was already closed.");
    if (error.message === "visit_not_found") return conflict("This table visit no longer exists.");
    return { ok: false, code: "error", error: GENERIC };
  }

  const result = data as { table_id?: string; cancelled?: number } | null;
  let token: string | null = null;
  if (result?.table_id) {
    const { data: table } = await client.from("tables").select("qr_token").eq("id", result.table_id).maybeSingle();
    token = table?.qr_token ?? null;
  }
  return { ok: true, token, cancelled: result?.cancelled ?? 0 };
}
