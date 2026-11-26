import { getOwnerForAction } from "@/lib/admin-context";
import { toCsv } from "@/lib/csv";
import {
  BILL_STATUS_LABEL,
  ORDER_STATUS_LABEL,
  billRef,
  businessDate,
  formatWeekday,
  orderRef,
  parseInsightsQuery,
} from "@/lib/insights";
import { InsightsError, loadExportLines } from "@/lib/insights-data";
import { parseSettings } from "@/lib/settings";

// GET /admin/insights/export?<same filters as the page>
// CSV for Excel (A-06): every line of every bill in the filtered list (all
// pages), one row per order item. Owner only (src/proxy.ts sends others away;
// this handler and the database check again).
export async function GET(request: Request) {
  const noStore = { "Cache-Control": "no-store" };
  const owner = await getOwnerForAction();
  if (!owner) return new Response("Please log in as the owner.", { status: 401, headers: noStore });

  const { data: restaurant } = await owner.supabase
    .from("restaurants")
    .select("currency_symbol, settings")
    .eq("id", owner.restaurantId)
    .single();
  if (!restaurant) return new Response("Restaurant not found.", { status: 404, headers: noStore });
  const settings = parseSettings(restaurant.settings);
  if (!settings.insights_enabled) return new Response("Insights is switched off.", { status: 403, headers: noStore });

  const today = businessDate(new Date(), settings.timezone, settings.business_day_start_hour);
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const query = parseInsightsQuery(params, today);

  try {
    const lines = await loadExportLines(owner.supabase, query);
    const currency = restaurant.currency_symbol;
    const csv = toCsv(
      [
        "Bill",
        "Order",
        "Date",
        "Day",
        "Time",
        "Item",
        "Quantity",
        `Unit price (${currency})`,
        `Line total (${currency})`,
        "Order status",
        "Bill status",
      ],
      lines.map((line) => [
        billRef(line.bill_ref),
        orderRef(line.order_ref),
        line.business_date,
        formatWeekday(line.business_date),
        line.order_time,
        line.item,
        line.quantity,
        line.unit_price,
        line.line_total,
        ORDER_STATUS_LABEL[line.order_status],
        BILL_STATUS_LABEL[line.bill_status],
      ]),
    );
    const name =
      query.range.from === query.range.to ? `sales-${query.range.from}.csv` : `sales-${query.range.from}-to-${query.range.to}.csv`;
    return new Response(csv, {
      headers: {
        ...noStore,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${name}"`,
      },
    });
  } catch (error) {
    if (error instanceof InsightsError && error.code === "not_allowed") {
      return new Response("Please log in as the owner.", { status: 403, headers: noStore });
    }
    if (error instanceof InsightsError && error.code === "disabled") {
      return new Response("Insights is switched off.", { status: 403, headers: noStore });
    }
    console.error(error);
    return new Response("The download could not be prepared. Please try again.", { status: 500, headers: noStore });
  }
}
