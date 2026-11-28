import "server-only";
import { z } from "zod";
import { parseSettings, type RestaurantSettings } from "@/lib/settings";
import { createAdminClient } from "@/lib/supabase/admin";
import { broadcastTableRefresh } from "@/lib/table-refresh";
import type {
  BillRef,
  CustomerOrder,
  MenuCategory,
  MenuResponse,
  OrdersResponse,
  PublicSettings,
  VisitEndResponse,
} from "./types";

// Customer data access. Customers have no login: the QR token is the only key.
// These functions use the service role (RLS is bypassed), so EVERY query below
// is scoped by the restaurant_id and table_id that the token resolved to.

type Admin = ReturnType<typeof createAdminClient>;

export type TableContext = {
  admin: Admin;
  token: string;
  table: { id: string; label: string };
  restaurant: {
    id: string;
    name: string;
    /** Selects the brand folder (src/brands). */
    slug: string;
    currency_symbol: string;
  };
  settings: RestaurantSettings;
};

const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{12,64}$/);

// Valid, active token -> table + restaurant. Anything else -> null (callers
// answer with a generic 404 so the response never says why).
export async function resolveTable(token: string): Promise<TableContext | null> {
  if (!tokenSchema.safeParse(token).success) return null;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("tables")
    .select(
      "id, label, is_active, restaurant:restaurants!inner(id, name, slug, currency_symbol, settings)",
    )
    .eq("qr_token", token)
    .maybeSingle();
  if (error) throw new Error("Could not read the table.");
  if (!data || !data.is_active) return null;
  const { settings, ...restaurant } = data.restaurant;
  return {
    admin,
    token,
    table: { id: data.id, label: data.label },
    restaurant,
    settings: parseSettings(settings),
  };
}

export function publicSettings(settings: RestaurantSettings): PublicSettings {
  return {
    order_notes_enabled: settings.order_notes_enabled,
    customer_can_cancel_order: settings.customer_can_cancel_order,
    payment_note: settings.payment_note,
    chat_enabled: settings.chat_enabled,
    call_waiter_enabled: settings.call_waiter_enabled,
    request_bill_enabled: settings.request_bill_enabled,
  };
}

// Active categories in order, each with its available items. Empty categories are left out.
export async function getMenu(ctx: TableContext): Promise<MenuResponse> {
  const restaurantId = ctx.restaurant.id;
  const [categories, items] = await Promise.all([
    ctx.admin
      .from("categories")
      .select("id, name")
      .eq("restaurant_id", restaurantId)
      .eq("is_active", true)
      .order("sort_order")
      .order("created_at"),
    ctx.admin
      .from("menu_items")
      .select("id, category_id, name, description, price, image_url")
      .eq("restaurant_id", restaurantId)
      .eq("is_available", true)
      .order("sort_order")
      .order("created_at"),
  ]);
  if (categories.error || items.error) throw new Error("Could not read the menu.");

  const byCategory = new Map<string, MenuCategory>(
    categories.data.map((c) => [c.id, { id: c.id, name: c.name, items: [] }]),
  );
  for (const { category_id, price, ...item } of items.data) {
    byCategory.get(category_id)?.items.push({ ...item, price: Number(price) });
  }

  const { name, currency_symbol } = ctx.restaurant;
  return {
    restaurant: { name, currency_symbol },
    settings: publicSettings(ctx.settings),
    table: { label: ctx.table.label },
    categories: [...byCategory.values()].filter((c) => c.items.length > 0),
  };
}

export async function getOpenVisitId(ctx: TableContext): Promise<string | null> {
  return (await getOpenVisit(ctx))?.id ?? null;
}

type VisitBillRow = { id: string; ref_no: number; bill_token: string | null; bill_printed_at: string | null };

const billRefOf = (v: VisitBillRow): BillRef | null =>
  v.bill_token && v.bill_printed_at ? { token: v.bill_token, ref_no: v.ref_no, printed_at: v.bill_printed_at } : null;

async function getOpenVisit(ctx: TableContext): Promise<VisitBillRow | null> {
  const { data, error } = await ctx.admin
    .from("visits")
    .select("id, ref_no, bill_token, bill_printed_at")
    .eq("restaurant_id", ctx.restaurant.id)
    .eq("table_id", ctx.table.id)
    .eq("status", "open")
    .maybeSingle();
  if (error) throw new Error("Could not read the visit.");
  return data;
}

// SRS 8.1: how a visit of THIS table ended, for a phone that remembers being
// part of it (it saw the visit id while the table was open): closed or not,
// its printed bill, and whether any order was served. Another table's visit,
// or an unknown id, gives found: false.
export async function getVisitEnd(ctx: TableContext, visitId: string): Promise<VisitEndResponse> {
  const { data, error } = await ctx.admin
    .from("visits")
    .select("id, status, ref_no, bill_token, bill_printed_at")
    .eq("id", visitId)
    .eq("restaurant_id", ctx.restaurant.id)
    .eq("table_id", ctx.table.id)
    .maybeSingle();
  if (error) throw new Error("Could not read the visit.");
  if (!data) return { found: false, closed: false, bill: null, served: false };
  const { count, error: countError } = await ctx.admin
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("restaurant_id", ctx.restaurant.id)
    .eq("table_id", ctx.table.id)
    .eq("visit_id", data.id)
    .eq("status", "served");
  if (countError) throw new Error("Could not read the orders.");
  return { found: true, closed: data.status === "closed", bill: billRefOf(data), served: (count ?? 0) > 0 };
}

const ORDER_COLUMNS =
  "id, status, note, total, created_at, accepted_at, ready_at, served_at, order_items(id, name_snapshot, price_snapshot, quantity, created_at)";

type OrderRow = {
  id: string;
  status: string;
  note: string | null;
  total: number;
  created_at: string;
  accepted_at: string | null;
  ready_at: string | null;
  served_at: string | null;
  order_items: { id: string; name_snapshot: string; price_snapshot: number; quantity: number }[];
};

function toCustomerOrder(row: OrderRow): CustomerOrder {
  return {
    id: row.id,
    status: row.status as CustomerOrder["status"],
    note: row.note,
    total: Number(row.total),
    created_at: row.created_at,
    accepted_at: row.accepted_at,
    ready_at: row.ready_at,
    served_at: row.served_at,
    items: row.order_items.map((i) => ({
      id: i.id,
      name: i.name_snapshot,
      price: Number(i.price_snapshot),
      quantity: i.quantity,
    })),
  };
}

// The open visit's orders, newest first, plus the running bill.
export async function getOrders(ctx: TableContext): Promise<OrdersResponse> {
  const settings = { ...publicSettings(ctx.settings), overdue_grace_minutes: ctx.settings.overdue_grace_minutes };
  const visit = await getOpenVisit(ctx);
  if (!visit) {
    return { visit_id: null, bill: null, orders: [], bill_total: 0, settings, server_now: new Date().toISOString() };
  }
  const visitId = visit.id;

  const { data, error } = await ctx.admin
    .from("orders")
    .select(ORDER_COLUMNS)
    .eq("restaurant_id", ctx.restaurant.id)
    .eq("table_id", ctx.table.id)
    .eq("visit_id", visitId)
    .order("created_at", { ascending: false })
    .order("created_at", { referencedTable: "order_items" });
  if (error) throw new Error("Could not read the orders.");

  const orders = (data as OrderRow[]).map(toCustomerOrder);
  const billCents = orders
    .filter((o) => o.status !== "cancelled" && o.status !== "rejected")
    .reduce((sum, o) => sum + Math.round(o.total * 100), 0);
  return {
    visit_id: visitId,
    bill: billRefOf(visit),
    orders,
    bill_total: billCents / 100,
    settings,
    server_now: new Date().toISOString(),
  };
}

export async function getOrder(ctx: TableContext, orderId: string, visitId?: string): Promise<CustomerOrder | null> {
  let query = ctx.admin
    .from("orders")
    .select(ORDER_COLUMNS)
    .eq("id", orderId)
    .eq("restaurant_id", ctx.restaurant.id)
    .eq("table_id", ctx.table.id);
  if (visitId) query = query.eq("visit_id", visitId);
  const { data, error } = await query
    .order("created_at", { referencedTable: "order_items" })
    .maybeSingle();
  if (error) throw new Error("Could not read the order.");
  return data ? toCustomerOrder(data as OrderRow) : null;
}

// "Refetch now" signal for every phone at this table (SRS section 4). The
// payload is empty: clients reload through the API. See broadcastTableRefresh.
export async function notifyTable(ctx: TableContext): Promise<void> {
  await broadcastTableRefresh(ctx.admin, ctx.token);
}
