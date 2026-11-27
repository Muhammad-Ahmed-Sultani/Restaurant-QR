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
import { addedReadyAt, readyAtFor } from "@/lib/counter-board";
import type { OrderStatus } from "@/lib/order-status";
import { enabledRequestTypes, REQUEST_TYPES, type RequestType } from "@/lib/service-board";
import { parseSettings, type RestaurantSettings } from "@/lib/settings";
import type {
  CounterFeatures,
  CounterMessage,
  CounterOrder,
  CounterRequest,
  CounterResult,
  CounterState,
  OpenOrderRef,
} from "./types";

type Client = SupabaseClient<Database>;

/**
 * Success also says which table changed, for the customer "refresh"
 * broadcast: its QR token when the write returned it, otherwise the table id
 * (the token is then looked up after the response has been sent).
 */
export type OperationResult =
  | (CounterResult & { ok: false })
  | { ok: true; token?: string | null; tableId?: string | null; ready_at?: string; cancelled?: number };

const GENERIC = "Something went wrong. Please try again.";
const conflict = (error: string): OperationResult => ({ ok: false, code: "conflict", error });
const disabled = (error: string): OperationResult => ({ ok: false, code: "disabled", error });

export const CHAT_OFF = "Chat is switched off for this restaurant.";
export const REQUESTS_OFF = "Waiter and bill requests are switched off for this restaurant.";

export const featuresOf = (settings: RestaurantSettings): CounterFeatures => ({
  chat: settings.chat_enabled,
  waiter: settings.call_waiter_enabled,
  bill: settings.request_bill_enabled,
});

/** The restaurant's current switches, read with the staff client. */
export async function loadFeatures(client: Client, restaurantId: string): Promise<CounterFeatures> {
  const { data, error } = await client.from("restaurants").select("settings").eq("id", restaurantId).single();
  if (error) throw new Error("Could not read the settings.");
  return featuresOf(parseSettings(data.settings));
}

export const enabledTypes = (features: CounterFeatures): RequestType[] =>
  enabledRequestTypes({ call_waiter_enabled: features.waiter, request_bill_enabled: features.bill });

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

// The whole dashboard in ONE round of parallel reads (a refresh follows every
// action). `now` is the server clock for countdowns. Requests and messages are
// read without waiting for the settings and dropped below when a switch is off.
export async function loadCounterState(client: Client, restaurantId: string, now: Date): Promise<CounterState> {
  const [restaurant, visits, openVisitOrders, unservedOrders, openRequests, openMessages] = await Promise.all([
    client.from("restaurants").select("id, name, slug, currency_symbol, settings").eq("id", restaurantId).single(),
    client
      .from("visits")
      .select("id, table_id, opened_at, table:tables(label)")
      .eq("restaurant_id", restaurantId)
      .eq("status", "open")
      .order("opened_at"),
    // Every order of an open visit ...
    client
      .from("orders")
      .select(`${ORDER_COLUMNS}, visit:visits!inner(status)`)
      .eq("restaurant_id", restaurantId)
      .eq("visit.status", "open")
      .order("created_at")
      .order("created_at", { referencedTable: "order_items" }),
    // ... plus anything still unserved anywhere, so nothing unserved can hide.
    client
      .from("orders")
      .select(ORDER_COLUMNS)
      .eq("restaurant_id", restaurantId)
      .in("status", ["pending", "accepted"])
      .order("created_at")
      .order("created_at", { referencedTable: "order_items" }),
    // Open waiter/bill requests (K-07).
    client
      .from("service_requests")
      .select("id, visit_id, table_id, type, created_at, table:tables(label)")
      .eq("restaurant_id", restaurantId)
      .eq("status", "open")
      .order("created_at"),
    // Chat of every open visit (K-08).
    client
      .from("messages")
      .select("id, visit_id, sender, body, created_at, read_by_staff_at, visit:visits!inner(status)")
      .eq("restaurant_id", restaurantId)
      .eq("visit.status", "open")
      .order("created_at")
      .order("id"),
  ]);
  if (restaurant.error || visits.error || openVisitOrders.error || unservedOrders.error || openRequests.error || openMessages.error) {
    throw new Error("Could not read the counter state.");
  }

  const { settings: storedSettings, ...brand } = restaurant.data;
  const settings = parseSettings(storedSettings);
  const features = featuresOf(settings);
  const types: readonly string[] = enabledTypes(features);

  const byId = new Map<string, OrderRow>();
  for (const row of [...(openVisitOrders.data as unknown as OrderRow[]), ...(unservedOrders.data as unknown as OrderRow[])]) {
    byId.set(row.id, row);
  }
  const orders = [...byId.values()].sort(
    (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id),
  );
  const requests = openRequests.data.filter((r) => types.includes(r.type));
  const messages = features.chat ? openMessages.data : [];

  return {
    restaurant: brand,
    wait_time_presets: settings.wait_time_presets,
    visits: visits.data.map((v) => ({
      id: v.id,
      table_id: v.table_id,
      table_label: v.table?.label ?? "?",
      opened_at: v.opened_at,
    })),
    orders: orders.map(toCounterOrder),
    features,
    requests: requests.flatMap((r): CounterRequest[] =>
      (REQUEST_TYPES as readonly string[]).includes(r.type)
        ? [
            {
              id: r.id,
              visit_id: r.visit_id,
              table_id: r.table_id,
              table_label: r.table?.label ?? "?",
              type: r.type as RequestType,
              created_at: r.created_at,
            },
          ]
        : [],
    ),
    messages: messages.map(
      (m): CounterMessage => ({
        id: m.id,
        visit_id: m.visit_id,
        sender: m.sender === "staff" ? "staff" : "customer",
        body: m.body,
        created_at: m.created_at,
        read_by_staff_at: m.read_by_staff_at,
      }),
    ),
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

// Add time (+2, +5, +10 or Other): only if ready_at is still exactly what the
// screen showed, so a double tap or a second screen adds the time once, never
// twice. New ready_at = later of now (server clock) and the shown ready_at,
// plus the minutes: on a late order the time counts from now.
export function addTimeToOrder(client: Client, orderId: string, shownReadyAt: string, minutes: number, now: Date) {
  return transition(
    client,
    orderId,
    "accepted",
    { ready_at: addedReadyAt(shownReadyAt, minutes, now).toISOString() },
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

const parseOpenOrders = (detail: string | undefined): OpenOrderRef[] => {
  try {
    const parsed: unknown = JSON.parse(detail ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((o: unknown): OpenOrderRef[] => {
      if (typeof o !== "object" || o === null) return [];
      const row = o as Record<string, unknown>;
      if (typeof row.id !== "string" || typeof row.status !== "string") return [];
      return [
        {
          id: row.id,
          status: row.status as OrderStatus,
          total: Number(row.total ?? 0),
          summary: typeof row.summary === "string" ? row.summary : "",
        },
      ];
    });
  } catch {
    return [];
  }
};

// Close table (SRS 8) through close_visit(): one transaction with the visit
// row locked. Only the orders in `cancelOrderIds` (the ones the staff member
// saw and confirmed) are cancelled; any other unserved order makes it refuse
// with the full current list. Open waiter/bill requests are marked seen.
export async function closeVisit(client: Client, visitId: string, cancelOrderIds: string[]): Promise<OperationResult> {
  const { data, error } = await client.rpc("close_visit", { p_visit_id: visitId, p_cancel_order_ids: cancelOrderIds });
  if (error) {
    if (error.message === "open_orders") {
      return {
        ok: false,
        code: "open_orders",
        error: "This table has orders that are not served.",
        open_orders: parseOpenOrders(error.details),
      };
    }
    if (error.message === "visit_not_open") return conflict("This table was already closed.");
    if (error.message === "visit_not_found") return conflict("This table visit no longer exists.");
    return { ok: false, code: "error", error: GENERIC };
  }

  const result = data as { table_id?: string; cancelled?: number } | null;
  return { ok: true, tableId: result?.table_id ?? null, cancelled: result?.cancelled ?? 0 };
}

/** The QR token of a table (for the refresh broadcast), or null. */
export async function tableToken(client: Client, tableId: string): Promise<string | null> {
  const { data } = await client.from("tables").select("qr_token").eq("id", tableId).maybeSingle();
  return data?.qr_token ?? null;
}

// K-07 "Seen": one conditional update (open -> seen), limited to the request
// types that are switched on. Two screens tapping Seen: one wins, the other
// is told it was already seen.
export async function markRequestSeen(
  client: Client,
  requestId: string,
  features: CounterFeatures,
  now: Date,
): Promise<OperationResult> {
  const types = enabledTypes(features);
  if (types.length === 0) return disabled(REQUESTS_OFF);
  const { data, error } = await client
    .from("service_requests")
    .update({ status: "seen", seen_at: now.toISOString() })
    .eq("id", requestId)
    .eq("status", "open")
    .in("type", types)
    .select("table:tables(qr_token)");
  if (error) return { ok: false, code: "error", error: GENERIC };
  if (data[0]) return { ok: true, token: data[0].table?.qr_token ?? null };

  const { data: current } = await client
    .from("service_requests")
    .select("type, status, table:tables(label)")
    .eq("id", requestId)
    .maybeSingle();
  if (!current) return conflict("This request no longer exists.");
  if (!(types as string[]).includes(current.type)) {
    return disabled(current.type === "bill" ? "Bill requests are switched off." : "Waiter calls are switched off.");
  }
  return conflict(`Table ${current.table?.label ?? "?"}'s request was already marked seen.`);
}

// K-08 reply. A plain insert with the staff client (RLS: own restaurant,
// sender "staff"). The database refuses a closed visit (trigger
// require_open_visit), also when the close happens at the same moment.
export async function sendStaffMessage(
  client: Client,
  restaurantId: string,
  visitId: string,
  body: string,
  features: CounterFeatures,
): Promise<OperationResult> {
  if (!features.chat) return disabled(CHAT_OFF);
  const { data, error } = await client
    .from("messages")
    .insert({ restaurant_id: restaurantId, visit_id: visitId, sender: "staff", body })
    .select("visit:visits(table_id)");
  if (error) {
    if (error.message === "visit_not_open") return conflict("This table was closed, so the message was not sent.");
    if (error.code === "23503" || error.code === "42501") return conflict("This table visit no longer exists.");
    return { ok: false, code: "error", error: GENERIC };
  }
  return { ok: true, tableId: data[0]?.visit?.table_id ?? null };
}

// K-08: the thread is on screen, so the table's messages are read by staff.
export async function markThreadRead(
  client: Client,
  visitId: string,
  features: CounterFeatures,
  now: Date,
): Promise<OperationResult> {
  if (!features.chat) return disabled(CHAT_OFF);
  const { error } = await client
    .from("messages")
    .update({ read_by_staff_at: now.toISOString() })
    .eq("visit_id", visitId)
    .eq("sender", "customer")
    .is("read_by_staff_at", null);
  if (error) return { ok: false, code: "error", error: GENERIC };
  return { ok: true };
}
