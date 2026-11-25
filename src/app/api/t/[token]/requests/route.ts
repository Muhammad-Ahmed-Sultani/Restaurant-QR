import { z } from "zod";
import { json, jsonError, notFound, serverError } from "@/lib/customer/http";
import { notifyTable, resolveTable } from "@/lib/customer/server";
import { createRequest, getOpenRequests, REQUEST_OFF } from "@/lib/customer/service";
import type { CreateRequestResponse, RequestsResponse } from "@/lib/customer/types";
import { enabledRequestTypes, requestTypeSchema } from "@/lib/service-board";

// C-11 "Call Waiter" / "Request Bill". Each type only when its switch is on.

// GET /api/t/{token}/requests: the open request of each enabled type.
export async function GET(_request: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await ctx.params;
    const table = await resolveTable(token);
    if (!table) return notFound();
    const types = enabledRequestTypes(table.settings);
    if (types.length === 0) return jsonError(403, "Requests are not available at this restaurant.");
    return json<RequestsResponse>({ requests: await getOpenRequests(table, types) });
  } catch (error) {
    console.error(error);
    return serverError();
  }
}

const createSchema = z.object({ type: requestTypeSchema }, "Unknown request.");

const CREATE_ERRORS: Record<string, [number, string]> = {
  table_not_found: [404, "This QR code isn't valid. Please ask the staff."],
  invalid_type: [400, "Unknown request."],
  visit_busy: [503, "The restaurant is busy for a moment. Please try again."],
  request_busy: [503, "The restaurant is busy for a moment. Please try again."],
};

// POST /api/t/{token}/requests  { type: "waiter" | "bill" }
// Idempotent while one is open: a second tap returns the open request (200)
// instead of creating another (201). Creates the visit if needed (SRS 8).
export async function POST(request: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await ctx.params;
    const table = await resolveTable(token);
    if (!table) return notFound();

    const parsed = createSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? "Unknown request.");
    const { type } = parsed.data;
    if (!enabledRequestTypes(table.settings).includes(type)) return jsonError(403, REQUEST_OFF[type]);

    const result = await createRequest(table, type);
    if ("error" in result) {
      const known = CREATE_ERRORS[result.error.message];
      if (known) return jsonError(known[0], known[1]);
      throw new Error(`customer_request_service failed: ${result.error.message}`);
    }
    if (result.created) await notifyTable(table);
    return json<CreateRequestResponse>(result, result.created ? 201 : 200);
  } catch (error) {
    console.error(error);
    return serverError();
  }
}
