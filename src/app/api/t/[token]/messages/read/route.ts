import { json, jsonError, notFound, serverError } from "@/lib/customer/http";
import { resolveTable } from "@/lib/customer/server";
import { CHAT_OFF, markRepliesRead } from "@/lib/customer/service";

// POST /api/t/{token}/messages/read: the chat tab is open on a phone at this
// table, so the restaurant's replies count as read (the unread badge clears
// for everyone at the table; the chat is shared).
export async function POST(_request: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await ctx.params;
    const table = await resolveTable(token);
    if (!table) return notFound();
    if (!table.settings.chat_enabled) return jsonError(403, CHAT_OFF);
    return json({ marked: await markRepliesRead(table, new Date()) });
  } catch (error) {
    console.error(error);
    return serverError();
  }
}
