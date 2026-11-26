import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/lib/database.types";
import { previousRange, type InsightsQuery } from "@/lib/insights";

// Reads for the Insights page and its CSV download (SRS A-06). Every number
// is computed in the database by the insights_* functions (migration
// 20261127120000_insights.sql), called with the owner's own session so RLS
// and the owner check both apply. Each function returns one jsonb value, so
// the API row limit never cuts a result short.

type Client = SupabaseClient<Database>;
type FunctionName = keyof Database["public"]["Functions"] & `insights_${string}`;

const num = z.coerce.number();
const billStatus = z.enum(["open", "completed", "cancelled"]);
const orderStatus = z.enum(["pending", "accepted", "served", "rejected", "cancelled"]);

const summarySchema = z.object({
  sales: num,
  bills: num,
  orders: num,
  items: num,
  cancelled_orders: num,
  cancelled_value: num,
  rejected_orders: num,
  rejected_value: num,
  open_orders: num,
  has_sample: z.boolean(),
});
export type InsightsSummary = z.infer<typeof summarySchema>;

const reportSchema = z.object({
  series: z.array(z.object({ start: z.string(), end: z.string(), sales: num, bills: num, orders: num })),
  hours: z.array(z.object({ hour: num, orders: num, sales: num })),
  weekdays: z.array(z.object({ dow: num, days: num, sales: num, bills: num })),
  items: z.array(z.object({ key: z.string(), name: z.string(), quantity: num, sales: num, on_menu: z.boolean() })),
});
export type InsightsReport = z.infer<typeof reportSchema>;
export type InsightsItem = InsightsReport["items"][number];

const billsSchema = z.object({
  total: num,
  sales: num,
  items: num,
  page: num,
  page_size: num,
  rows: z.array(
    z.object({
      visit_id: z.string(),
      ref_no: num,
      status: billStatus,
      is_sample: z.boolean(),
      first_at: z.string(),
      business_date: z.string(),
      sales: num,
      items: num,
      orders: num,
    }),
  ),
});
export type BillsPage = z.infer<typeof billsSchema>;
export type BillRow = BillsPage["rows"][number];

const billSchema = z
  .object({
    visit_id: z.string(),
    ref_no: num,
    visit_status: z.enum(["open", "closed"]),
    is_sample: z.boolean(),
    first_at: z.string().nullable(),
    business_date: z.string().nullable(),
    orders: z.array(
      z.object({
        id: z.string(),
        ref_no: num,
        created_at: z.string(),
        status: orderStatus,
        items: z.array(z.object({ name: z.string(), quantity: num, unit_price: num })),
      }),
    ),
  })
  .nullable();
export type BillDetail = NonNullable<z.infer<typeof billSchema>>;

const exportSchema = z.array(
  z.object({
    bill_ref: num,
    order_ref: num,
    business_date: z.string(),
    order_time: z.string(),
    item: z.string(),
    quantity: num,
    unit_price: num,
    line_total: num,
    order_status: orderStatus,
    bill_status: billStatus,
  }),
);
export type ExportLine = z.infer<typeof exportSchema>[number];

export class InsightsError extends Error {
  constructor(
    readonly code: "not_allowed" | "disabled" | "failed",
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(client: Client, fn: FunctionName, args: Record<string, unknown>, schema: z.ZodType<T>): Promise<T> {
  // The generated Args types mark every parameter as non-null; the functions
  // accept null for "no filter", so the arguments are passed untyped.
  const { data, error } = await client.rpc(fn, args as never);
  if (error) {
    if (error.code === "42501") throw new InsightsError("not_allowed", "Only the owner can see Insights.");
    if (error.message === "insights_disabled") throw new InsightsError("disabled", "Insights is switched off.");
    throw new InsightsError("failed", `${fn}: ${error.message}`);
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new InsightsError("failed", `${fn}: unexpected response`);
  return parsed.data;
}

/** Filters shared by the bills list and the CSV download. */
function filterArgs(query: InsightsQuery) {
  // Text that is not a bill or order number matches no bill (the page says why).
  const ref = query.q ? (query.ref ?? { kind: "any" as const, number: -1 }) : null;
  return {
    p_from: query.range.from,
    p_to: query.range.to,
    p_status: query.status,
    p_item: query.item,
    p_ref_kind: ref?.kind ?? null,
    p_ref_no: ref?.number ?? null,
  };
}

export const BILLS_PAGE_SIZE = 20;

/** Everything the page shows for one set of filters, in parallel. */
export async function loadInsights(client: Client, query: InsightsQuery) {
  const previous = previousRange(query.range, query.preset);
  const [summary, previousSummary, report, bills] = await Promise.all([
    call(client, "insights_summary", { p_from: query.range.from, p_to: query.range.to }, summarySchema),
    call(client, "insights_summary", { p_from: previous.from, p_to: previous.to }, summarySchema),
    call(client, "insights_report", { p_from: query.range.from, p_to: query.range.to, p_group: query.group }, reportSchema),
    call(
      client,
      "insights_bills",
      { ...filterArgs(query), p_sort: query.sort, p_page: query.page, p_page_size: BILLS_PAGE_SIZE },
      billsSchema,
    ),
  ]);
  return { previous, summary, previousSummary, report, bills };
}

/** One bill with its orders, or null when it is not this owner's bill. */
export function loadBill(client: Client, visitId: string) {
  return call(client, "insights_bill", { p_visit_id: visitId }, billSchema);
}

/** Every order line of the filtered bills (CSV download), oldest first. */
export function loadExportLines(client: Client, query: InsightsQuery) {
  return call(client, "insights_export", filterArgs(query), exportSchema);
}
