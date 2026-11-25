"use server";

import { z } from "zod";
import {
  acceptOrder,
  bumpOrder,
  cancelOrder,
  closeVisit,
  loadFeatures,
  markRequestSeen,
  markThreadRead,
  rejectOrder,
  sendStaffMessage,
  serveOrder,
  type OperationResult,
} from "@/lib/counter/operations";
import { COUNTER_SESSION_ERROR, getCounterStaff } from "@/lib/counter/session";
import type { CounterResult } from "@/lib/counter/types";
import { messageBodySchema } from "@/lib/service-board";
import { broadcastTableRefresh } from "@/lib/table-refresh";

// Counter actions (SRS 9.2). Server Actions are public POST endpoints, so each
// one checks the session (counter or owner), validates its input with zod and
// works through the staff client: RLS keeps it inside the user's restaurant.
// After a change, the table's phones get the Phase 3 "refresh" broadcast.

const orderId = z.uuid();
const schemas = {
  accept: z.object({
    orderId,
    minutes: z.number().int("Minutes must be a whole number.").min(1, "At least 1 minute.").max(240, "At most 240 minutes."),
  }),
  bump: z.object({ orderId, readyAt: z.string().refine((s) => !Number.isNaN(Date.parse(s)), "Invalid time.") }),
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
    if (result.token) await broadcastTableRefresh(staff.supabase, result.token);
    return { ok: true, ready_at: result.ready_at, cancelled: result.cancelled };
  } catch (error) {
    console.error(error);
    return { ok: false, code: "error", error: "Something went wrong. Please try again." };
  }
}

export async function accept(input: unknown) {
  return run(schemas.accept, input, (s, d) => acceptOrder(s.supabase, d.orderId, d.minutes, new Date()));
}

export async function bump(input: unknown) {
  return run(schemas.bump, input, (s, d) => bumpOrder(s.supabase, d.orderId, d.readyAt));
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

// K-07, K-08. The switches are read fresh for every action: a feature that
// was switched off is rejected even if the screen still shows it.

export async function seenRequest(input: unknown) {
  return run(schemas.seen, input, async (s, d) =>
    markRequestSeen(s.supabase, d.requestId, await loadFeatures(s.supabase, s.restaurantId), new Date()),
  );
}

export async function reply(input: unknown) {
  return run(schemas.reply, input, async (s, d) =>
    sendStaffMessage(s.supabase, s.restaurantId, d.visitId, d.body, await loadFeatures(s.supabase, s.restaurantId)),
  );
}

export async function readThread(input: unknown) {
  return run(schemas.thread, input, async (s, d) =>
    markThreadRead(s.supabase, d.visitId, await loadFeatures(s.supabase, s.restaurantId), new Date()),
  );
}
