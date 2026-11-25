import { z } from "zod";
import { json, jsonError, notFound, serverError } from "@/lib/customer/http";
import { notifyTable, resolveTable } from "@/lib/customer/server";
import { CHAT_OFF, getMessages, sendCustomerMessage } from "@/lib/customer/service";
import type { MessagesResponse, SendMessageResponse } from "@/lib/customer/types";
import { messageBodySchema } from "@/lib/service-board";

// C-10 chat. Only when the restaurant has chat_enabled; otherwise 403.

// GET /api/t/{token}/messages: the open visit's messages, oldest first.
export async function GET(_request: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await ctx.params;
    const table = await resolveTable(token);
    if (!table) return notFound();
    if (!table.settings.chat_enabled) return jsonError(403, CHAT_OFF);
    return json<MessagesResponse>({ messages: await getMessages(table) });
  } catch (error) {
    console.error(error);
    return serverError();
  }
}

const sendSchema = z.object({ body: messageBodySchema }, "Type a message.");

const SEND_ERRORS: Record<string, [number, string]> = {
  table_not_found: [404, "This QR code isn't valid. Please ask the staff."],
  invalid_body: [400, "A message must be 1 to 500 characters."],
  visit_busy: [503, "The restaurant is busy for a moment. Please try again."],
};

// POST /api/t/{token}/messages  { body }
// Creates the table's visit if there is none (SRS 8). Every phone at the
// table and the counter refresh.
export async function POST(request: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await ctx.params;
    const table = await resolveTable(token);
    if (!table) return notFound();
    if (!table.settings.chat_enabled) return jsonError(403, CHAT_OFF);

    const parsed = sendSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? "Type a message.");

    const result = await sendCustomerMessage(table, parsed.data.body);
    if ("error" in result) {
      const known = SEND_ERRORS[result.error.message];
      if (known) return jsonError(known[0], known[1]);
      throw new Error(`customer_send_message failed: ${result.error.message}`);
    }
    await notifyTable(table);
    return json<SendMessageResponse>({ message: result.message }, 201);
  } catch (error) {
    console.error(error);
    return serverError();
  }
}
