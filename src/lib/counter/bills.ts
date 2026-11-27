// Counter bills (SRS K-11, K-12): print a table's bill, close the table after
// printing, find any bill of the restaurant by its number. Every function
// takes the logged-in STAFF client, so RLS keeps it inside the staff member's
// restaurant; the database functions (migration 20261127140000_bills.sql)
// lock the visit so nothing can slip in between.
//
// Used by src/app/counter/actions.ts and scripts/race-test.ts, so no
// "server-only" import and no Next.js APIs here.
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildBill, parseBillSnapshot, type BillSnapshot } from "@/lib/bill";
import type { Database } from "@/lib/database.types";
import type { OrderStatus } from "@/lib/order-status";
import type { RestaurantSettings } from "@/lib/settings";
import { billUrl } from "@/lib/table-url";
import { generateBillToken } from "@/lib/tokens";
import type { BillFailure, BillResult, CloseBilledResult, OpenOrderRef, PrintableBill } from "./types";

type Client = SupabaseClient<Database>;
export type BillRestaurant = { name: string; currency_symbol: string; settings: RestaurantSettings };

const GENERIC = "Something went wrong. Please try again.";
const failure = (code: "conflict" | "not_found" | "error", error: string): BillFailure => ({ ok: false, code, error });

const summary = (items: { name: string; quantity: number }[]) => items.map((i) => `${i.quantity}× ${i.name}`).join(", ");

/** Snapshot + restaurant -> what the counter prints. `printedAt` is the server clock. */
export function toPrintable(snapshot: BillSnapshot, restaurant: BillRestaurant, printedAt: Date): PrintableBill {
  const bill = buildBill(snapshot);
  return {
    visit_id: snapshot.visit_id,
    ref_no: snapshot.ref_no,
    status: snapshot.status,
    table_label: snapshot.table_label,
    printed_at: printedAt.toISOString(),
    lines: bill.lines,
    total: bill.total,
    item_count: bill.itemCount,
    order_ids: bill.orderIds,
    unserved: bill.unserved.map((o) => ({
      id: o.id,
      ref_no: o.ref_no,
      status: o.status,
      total: o.items.reduce((sum, i) => sum + Math.round(i.price * 100) * i.quantity, 0) / 100,
      summary: summary(o.items),
    })),
    restaurant: {
      name: restaurant.name,
      currency_symbol: restaurant.currency_symbol,
      address: restaurant.settings.address.trim(),
      phone: restaurant.settings.phone.trim(),
      timezone: restaurant.settings.timezone,
    },
    url: snapshot.bill_token ? billUrl(snapshot.bill_token) : null,
  };
}

/** Order lists in the database's error DETAIL (prepare_bill, close_visit_billed). */
export function parseOrderRefs(value: unknown): OpenOrderRef[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((o: unknown): OpenOrderRef[] => {
    if (typeof o !== "object" || o === null) return [];
    const row = o as Record<string, unknown>;
    if (typeof row.id !== "string" || typeof row.status !== "string") return [];
    return [
      {
        id: row.id,
        ref_no: row.ref_no === undefined || row.ref_no === null ? undefined : Number(row.ref_no),
        status: row.status as OrderStatus,
        total: Number(row.total ?? 0),
        summary: typeof row.summary === "string" ? row.summary : "",
      },
    ];
  });
}

const parseDetail = (detail: string | undefined): unknown => {
  try {
    return JSON.parse(detail ?? "null");
  } catch {
    return null;
  }
};

// Print (K-11). An open table with an unserved order that staff have not
// seen in the warning (not in `unservedIds`) is refused with the full list.
// Gives the visit its digital bill token the first time; an open table's
// phones then show the bill. Returns exactly what is printed.
export async function prepareBill(
  client: Client,
  restaurant: BillRestaurant,
  visitId: string,
  unservedIds: string[],
  now: Date,
): Promise<BillResult> {
  const { data, error } = await client.rpc("prepare_bill", {
    p_visit_id: visitId,
    p_token: generateBillToken(),
    p_unserved_ids: unservedIds,
  });
  if (error) {
    if (error.message === "unserved_orders") {
      return {
        ok: false,
        code: "unserved",
        error: "This table has orders that are not served yet.",
        unserved: parseOrderRefs(parseDetail(error.details)),
      };
    }
    if (error.message === "visit_not_found") return failure("not_found", "This bill no longer exists.");
    return failure("error", GENERIC);
  }
  return { ok: true, bill: toPrintable(parseBillSnapshot(data), restaurant, now) };
}

// "Close this table?" -> Yes after printing (K-11). Closes only if the table
// still has exactly the orders on the printed bill; the bill's unserved
// orders become served in the same transaction (sales = printed bill).
export async function closeBilled(client: Client, visitId: string, orderIds: string[]): Promise<CloseBilledResult & { tableId?: string }> {
  const { data, error } = await client.rpc("close_visit_billed", { p_visit_id: visitId, p_bill_order_ids: orderIds });
  if (error) {
    if (error.message === "bill_changed") {
      const detail = parseDetail(error.details) as { added?: unknown; removed?: unknown } | null;
      return {
        ok: false,
        code: "bill_changed",
        error: "The table changed after the bill was printed, so it was not closed.",
        added: parseOrderRefs(detail?.added),
        removed: parseOrderRefs(detail?.removed),
      };
    }
    if (error.message === "visit_not_open") return failure("conflict", "This table was already closed.");
    if (error.message === "visit_not_found") return failure("conflict", "This table visit no longer exists.");
    return failure("error", GENERIC);
  }
  const result = data as { served?: number; table_id?: string } | null;
  return { ok: true, served: result?.served ?? 0, tableId: result?.table_id };
}

// Find bill (K-12): any bill of this restaurant, open or closed, by number.
// Reading changes nothing (no token is made until it is printed).
export async function findBill(
  client: Client,
  restaurantId: string,
  restaurant: BillRestaurant,
  refNo: number,
  now: Date,
): Promise<BillResult> {
  const { data: visit, error } = await client
    .from("visits")
    .select("id")
    .eq("restaurant_id", restaurantId)
    .eq("ref_no", refNo)
    .maybeSingle();
  if (error) return failure("error", GENERIC);
  if (!visit) return failure("not_found", `No bill B-${refNo} in this restaurant. Check the number and try again.`);
  const { data, error: snapError } = await client.rpc("bill_snapshot", { p_visit_id: visit.id });
  if (snapError) return failure("error", GENERIC);
  if (!data) return failure("not_found", `No bill B-${refNo} in this restaurant. Check the number and try again.`);
  return { ok: true, bill: toPrintable(parseBillSnapshot(data), restaurant, now) };
}

/** The QR token of a visit's table (for the customer refresh broadcast), or null. */
export async function visitTableToken(client: Client, visitId: string): Promise<string | null> {
  const { data } = await client.from("visits").select("table:tables(qr_token)").eq("id", visitId).maybeSingle();
  return data?.table?.qr_token ?? null;
}
