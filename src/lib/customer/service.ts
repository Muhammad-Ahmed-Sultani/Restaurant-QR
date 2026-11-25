import "server-only";
import { z } from "zod";
import { REQUEST_TYPES, type RequestType } from "@/lib/service-board";
import { getOpenVisitId, type TableContext } from "./server";
import type { ChatMessage, OpenRequest } from "./types";

// Chat (C-10) and waiter/bill requests (C-11) for the customer API. Same
// rules as server.ts: service role, so every query is scoped by the
// restaurant and table the QR token resolved to. Writes go through the
// database functions customer_send_message() and customer_request_service(),
// which create the visit lazily and never write into a closed visit.

// 403 texts when a switch is off (SRS 6: the route rejects the request).
export const CHAT_OFF = "Chat is not available at this restaurant.";
export const REQUEST_OFF: Record<RequestType, string> = {
  waiter: "Calling a waiter is not available here. Please ask the staff.",
  bill: "Requesting the bill is not available here. Please ask the staff.",
};

const MESSAGE_COLUMNS = "id, sender, body, created_at, read_by_customer_at";

const messageRow = z.object({
  id: z.string(),
  sender: z.enum(["customer", "staff"]),
  body: z.string(),
  created_at: z.string(),
  read_by_customer_at: z.string().nullable(),
});

const requestRow = z.object({
  id: z.string(),
  type: z.enum(REQUEST_TYPES),
  created_at: z.string(),
  created: z.boolean().optional(),
});

/** Messages of the table's open visit, oldest first. None without a visit. */
export async function getMessages(ctx: TableContext): Promise<ChatMessage[]> {
  const visitId = await getOpenVisitId(ctx);
  if (!visitId) return [];
  const { data, error } = await ctx.admin
    .from("messages")
    .select(MESSAGE_COLUMNS)
    .eq("restaurant_id", ctx.restaurant.id)
    .eq("visit_id", visitId)
    .order("created_at")
    .order("id");
  if (error) throw new Error("Could not read the messages.");
  return z.array(messageRow).parse(data);
}

export type DbError = { message: string };

/** Sends a customer message. Errors carry the database's reason (invalid_body, ...). */
export async function sendCustomerMessage(
  ctx: TableContext,
  body: string,
): Promise<{ message: ChatMessage } | { error: DbError }> {
  const { data, error } = await ctx.admin.rpc("customer_send_message", { p_table_id: ctx.table.id, p_body: body });
  if (error) return { error };
  return { message: messageRow.parse(data) };
}

/** Marks every staff reply in the open visit as read by the table. */
export async function markRepliesRead(ctx: TableContext, now: Date): Promise<number> {
  const visitId = await getOpenVisitId(ctx);
  if (!visitId) return 0;
  const { data, error } = await ctx.admin
    .from("messages")
    .update({ read_by_customer_at: now.toISOString() })
    .eq("restaurant_id", ctx.restaurant.id)
    .eq("visit_id", visitId)
    .eq("sender", "staff")
    .is("read_by_customer_at", null)
    .select("id");
  if (error) throw new Error("Could not mark the messages read.");
  return data.length;
}

/** The open request of each enabled type (null = none open). */
export async function getOpenRequests(
  ctx: TableContext,
  types: RequestType[],
): Promise<Record<RequestType, OpenRequest | null>> {
  const result: Record<RequestType, OpenRequest | null> = { waiter: null, bill: null };
  const visitId = await getOpenVisitId(ctx);
  if (!visitId || types.length === 0) return result;
  const { data, error } = await ctx.admin
    .from("service_requests")
    .select("id, type, created_at")
    .eq("restaurant_id", ctx.restaurant.id)
    .eq("table_id", ctx.table.id)
    .eq("visit_id", visitId)
    .eq("status", "open")
    .in("type", types);
  if (error) throw new Error("Could not read the requests.");
  for (const row of z.array(requestRow).parse(data)) {
    result[row.type] = { id: row.id, type: row.type, created_at: row.created_at };
  }
  return result;
}

/** Creates the request, or returns the one already open (created = false). */
export async function createRequest(
  ctx: TableContext,
  type: RequestType,
): Promise<{ request: OpenRequest; created: boolean } | { error: DbError }> {
  const { data, error } = await ctx.admin.rpc("customer_request_service", { p_table_id: ctx.table.id, p_type: type });
  if (error) return { error };
  const row = requestRow.parse(data);
  return { request: { id: row.id, type: row.type, created_at: row.created_at }, created: row.created === true };
}
