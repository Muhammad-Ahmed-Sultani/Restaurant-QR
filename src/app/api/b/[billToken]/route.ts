import { json, jsonError, serverError } from "@/lib/customer/http";
import { loadDigitalBill } from "@/lib/customer/digital-bill";
import type { DigitalBill } from "@/lib/customer/types";

// GET /api/b/{billToken}: one digital bill as JSON (SRS C-13), for the bill
// sheet on the table's ordering page. Read-only; the token is the only key.
export async function GET(_request: Request, ctx: { params: Promise<{ billToken: string }> }) {
  try {
    const { billToken } = await ctx.params;
    const bill = await loadDigitalBill(billToken);
    if (!bill) return jsonError(404, "We couldn't find this bill. Please ask the staff.");
    return json<DigitalBill>(bill);
  } catch (error) {
    console.error(error);
    return serverError();
  }
}
