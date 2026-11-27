"use server";

import { after } from "next/server";
import { z } from "zod";
import { MINUTES_MAX, MINUTES_MIN } from "@/lib/counter-board";
import {
  acceptOrder,
  addTimeToOrder,
  cancelOrder,
  closeVisit,
  markRequestSeen,
  markThreadRead,
  rejectOrder,
  sendStaffMessage,
  serveOrder,
  tableToken,
  type OperationResult,
} from "@/lib/counter/operations";
import { COUNTER_SESSION_ERROR, getCounterStaff } from "@/lib/counter/session";
import type { CounterResult } from "@/lib/counter/types";
import { messageBodySchema } from "@/lib/service-board";
import { broadcastTableRefresh } from "@/lib/table-refresh";

// Counter actions (SRS 9.2). Server Actions are public POST endpoints, so EACH
// one checks the session (counter or owner) itself, validates its input with
// zod and works through the staff client: RLS keeps it inside the user's
// restaurant. (src/proxy.ts skips these POSTs so the session is not checked
// twice; the check here is the one that counts.)
// After a change the table's phones get the "refresh" broadcast. It is sent
// after the response (after()), so the button does not wait for it; the
// customer screen also polls every 5 s.

const orderId = z.uuid();
const minutes = z
  .number()
  .int("Minutes must be a whole number.")
  .min(MINUTES_MIN, `At least ${MINUTES_MIN} minute.`)
  .max(MINUTES_MAX, `At most ${MINUTES_MAX} minutes.`);
const schemas = {
  accept: z.object({ orderId, minutes }),
  addTime: z.object({
    orderId,
    minutes,
    // The ready time the screen showed: the time is added only if it is still current.
    readyAt: z.string().refine((s) => !Number.isNaN(Date.parse(s)), "Invalid time."),
  }),
  order: z.object({ orderId }),
  cancel: z.object({ orderId, expected: z.enum(["pending", "accepted"]) }),
  // The ids of the unserved orders the staff member saw and confirmed.
  close: z.object({ visitId: z.uuid(), cancelOrderIds: z.array(z.uuid()).max(100) }),
  seen: z.object({ requestId: z.uuid() }),
  reply: z.object({ visitId: z.uuid(), body: messageBodySchema }),
  thread: z.object({ visitId: z.uuid() }),
};

type Staff = NonNullable<Awaited<ReturnType<typeof getCounterStaff>>>;

async function run<S extends z.ZodType>(
  schema: S,
  input: unknown,
  operation: (staff: Staff, data: z.infer<S>) => Promise<OperationResult>,
): Promise<CounterResult> {
  const staff = await getCounterStaff();
  if (!staff) return { ok: false, code: "session", error: COUNTER_SESSION_ERROR };
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: "invalid", error: parsed.error.issues[0]?.message ?? "Invalid request." };
  }
  try {
    const result = await operation(staff, parsed.data);
    if (!result.ok) return result;
    if (result.token || result.tableId) {
      const { token, tableId } = result;
      after(async () => {
        const qr = token ?? (tableId ? await tableToken(staff.supabase, tableId) : null);
        if (qr) await broadcastTableRefresh(staff.supabase, qr);
      });
    }
    return { ok: true, ready_at: result.ready_at, cancelled: result.cancelled };
  } catch (error) {
    console.error(error);
    return { ok: false, code: "error", error: "Something went wrong. Please try again." };
  }
}

export async function accept(input: unknown) {
  return run(schemas.accept, input, (s, d) => acceptOrder(s.supabase, d.orderId, d.minutes, new Date()));
}

export async function addTime(input: unknown) {
  return run(schemas.addTime, input, (s, d) => addTimeToOrder(s.supabase, d.orderId, d.readyAt, d.minutes, new Date()));
}

export async function serve(input: unknown) {
  return run(schemas.order, input, (s, d) => serveOrder(s.supabase, d.orderId, new Date()));
}

export async function reject(input: unknown) {
  return run(schemas.order, input, (s, d) => rejectOrder(s.supabase, d.orderId));
}

export async function cancel(input: unknown) {
  return run(schemas.cancel, input, (s, d) => cancelOrder(s.supabase, d.orderId, d.expected));
}

export async function closeTable(input: unknown) {
  return run(schemas.close, input, (s, d) => closeVisit(s.supabase, d.visitId, d.cancelOrderIds));
}

// K-07, K-08. The switches are read fresh with the session on every action: a
// feature that was switched off is rejected even if the screen still shows it.

export async function seenRequest(input: unknown) {
  return run(schemas.seen, input, (s, d) => markRequestSeen(s.supabase, d.requestId, s.features, new Date()));
}

export async function reply(input: unknown) {
  return run(schemas.reply, input, (s, d) => sendStaffMessage(s.supabase, s.restaurantId, d.visitId, d.body, s.features));
}

export async function readThread(input: unknown) {
  return run(schemas.thread, input, (s, d) => markThreadRead(s.supabase, d.visitId, s.features, new Date()));
}
