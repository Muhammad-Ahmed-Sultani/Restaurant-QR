import { z } from "zod";
import { json, jsonError, notFound, serverError } from "@/lib/customer/http";
import { getOrder, getOrders, notifyTable, resolveTable } from "@/lib/customer/server";
import type { PlaceOrderResponse } from "@/lib/customer/types";

// GET /api/t/{token}/orders: the table's open visit orders, bill and server time.
export async function GET(_request: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await ctx.params;
    const table = await resolveTable(token);
    if (!table) return notFound();
    return json(await getOrders(table));
  } catch (error) {
    console.error(error);
    return serverError();
  }
}

// The client never sends prices, totals, table or restaurant. Unknown keys
// (for example a "price" field) are stripped and ignored.
const QUANTITY_ERROR = "Each quantity must be a whole number from 1 to 50.";
const orderSchema = z.object(
  {
    items: z
      .array(
        z.object({
          menu_item_id: z.uuid("Some items in your cart are not valid."),
          quantity: z.number(QUANTITY_ERROR).int(QUANTITY_ERROR).min(1, QUANTITY_ERROR).max(50, QUANTITY_ERROR),
        }),
        "Your cart is empty.",
      )
      .min(1, "Your cart is empty.")
      .max(50, "That's a lot of different items. Please split the order.")
      .refine((items) => new Set(items.map((i) => i.menu_item_id)).size === items.length, {
        message: "Each item can appear only once.",
      }),
    note: z.string().trim().max(300, "The special request can be at most 300 characters.").optional(),
  },
  "Invalid order.",
);

const PLACE_ORDER_ERRORS: Record<string, [number, string]> = {
  table_not_found: [404, "This QR code isn't valid. Please ask the staff."],
  empty_order: [400, "Your cart is empty."],
  too_many_lines: [400, "That's a lot of different items. Please split the order."],
  invalid_items: [400, "Some items in your cart are not valid."],
  note_too_long: [400, "The special request can be at most 300 characters."],
};

// POST /api/t/{token}/orders  { items: [{ menu_item_id, quantity }], note? }
export async function POST(request: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await ctx.params;
    const table = await resolveTable(token);
    if (!table) return notFound();

    const body: unknown = await request.json().catch(() => null);
    const parsed = orderSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(400, parsed.error.issues[0]?.message ?? "Invalid order.");
    }
    const note = parsed.data.note ?? "";
    if (note && !table.settings.order_notes_enabled) {
      return jsonError(400, "Special requests are not available at this restaurant.");
    }

    const { data: orderId, error } = await table.admin.rpc("place_order", {
      p_table_id: table.table.id,
      p_note: note,
      p_items: parsed.data.items,
    });
    if (error) {
      if (error.message === "items_unavailable") {
        let ids: string[] = [];
        try {
          ids = z.array(z.string()).parse(JSON.parse(error.details ?? "[]"));
        } catch {}
        return jsonError(409, "Some items are no longer available. We've updated your cart.", {
          unavailable_ids: ids,
        });
      }
      const known = PLACE_ORDER_ERRORS[error.message];
      if (known) return jsonError(known[0], known[1]);
      throw new Error(`place_order failed: ${error.message}`);
    }

    const order = await getOrder(table, orderId);
    if (!order) throw new Error("New order not found.");
    await notifyTable(table);
    return json<PlaceOrderResponse>({ order }, 201);
  } catch (error) {
    console.error(error);
    return serverError();
  }
}
