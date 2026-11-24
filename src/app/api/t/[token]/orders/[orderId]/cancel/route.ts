import { z } from "zod";
import { json, jsonError, notFound, serverError } from "@/lib/customer/http";
import { getOpenVisitId, getOrder, notifyTable, resolveTable } from "@/lib/customer/server";

// POST /api/t/{token}/orders/{orderId}/cancel
// Only while the order is pending, only in this table's open visit, and only
// if the restaurant allows it (customer_can_cancel_order).
export async function POST(_request: Request, ctx: { params: Promise<{ token: string; orderId: string }> }) {
  try {
    const { token, orderId } = await ctx.params;
    const table = await resolveTable(token);
    if (!table) return notFound();
    if (!table.settings.customer_can_cancel_order) {
      return jsonError(403, "Orders can't be cancelled here. Please ask the staff.");
    }
    if (!z.uuid().safeParse(orderId).success) return jsonError(404, "Order not found.");

    const visitId = await getOpenVisitId(table);
    if (!visitId) return jsonError(404, "Order not found.");

    // One conditional update: if the counter accepts at the same moment, only
    // one of the two wins and this matches 0 rows.
    const { data, error } = await table.admin
      .from("orders")
      .update({ status: "cancelled", cancelled_by: "customer" })
      .eq("id", orderId)
      .eq("restaurant_id", table.restaurant.id)
      .eq("table_id", table.table.id)
      .eq("visit_id", visitId)
      .eq("status", "pending")
      .select("id");
    if (error) throw new Error(`Cancel failed: ${error.message}`);

    if (data.length === 0) {
      const existing = await getOrder(table, orderId, visitId);
      if (!existing) return jsonError(404, "Order not found.");
      return jsonError(409, "The restaurant has already started on this order, so it can't be cancelled. Please ask the staff.");
    }

    await notifyTable(table);
    return json({ order: await getOrder(table, orderId, visitId) });
  } catch (error) {
    console.error(error);
    return serverError();
  }
}
