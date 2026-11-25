// Pure chat and service-request logic shared by the customer app and the
// counter (SRS C-10, C-11, K-07, K-08). No clock access, no I/O.
// Tested in service-board.test.ts.
import { z } from "zod";

export const MESSAGE_MAX = 500;
export const REQUEST_TYPES = ["waiter", "bill"] as const;
export type RequestType = (typeof REQUEST_TYPES)[number];
export type Sender = "customer" | "staff";

// One message body, as both sides validate it: trimmed, 1 to 500 characters.
// (The database counts characters too, so a body that passes here always fits.)
export const messageBodySchema = z
  .string("Type a message.")
  .trim()
  .min(1, "Type a message.")
  .max(MESSAGE_MAX, `A message can be at most ${MESSAGE_MAX} characters.`);

export const requestTypeSchema = z.enum(REQUEST_TYPES, "Unknown request.");

export type RequestSwitches = { call_waiter_enabled: boolean; request_bill_enabled: boolean };

// Which request types a restaurant has switched on.
export function enabledRequestTypes(settings: RequestSwitches): RequestType[] {
  return REQUEST_TYPES.filter((type) =>
    type === "waiter" ? settings.call_waiter_enabled : settings.request_bill_enabled,
  );
}

// Customer side: staff replies nobody at the table has opened yet.
export function unreadForCustomer(messages: { sender: Sender; read_by_customer_at: string | null }[]): number {
  return messages.filter((m) => m.sender === "staff" && m.read_by_customer_at === null).length;
}

type ThreadMessage = { id: string; visit_id: string; sender: Sender; created_at: string; read_by_staff_at: string | null };
type ThreadVisit = { id: string; table_id: string; table_label: string };

export type ChatThread<M extends ThreadMessage = ThreadMessage> = {
  visit_id: string;
  table_id: string;
  table_label: string;
  /** Oldest first, for display. */
  messages: M[];
  last_at: string;
  /** Customer messages staff have not read yet. */
  unread: number;
};

const byTime = (a: { created_at: string; id: string }, b: { created_at: string; id: string }) =>
  Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id);

// Counter inbox (K-08): one thread per open visit that has messages, newest
// activity first. Messages of visits that are not open are ignored.
export function chatThreads<M extends ThreadMessage>(visits: ThreadVisit[], messages: M[]): ChatThread<M>[] {
  const byVisit = new Map<string, M[]>();
  for (const message of messages) {
    const list = byVisit.get(message.visit_id);
    if (list) list.push(message);
    else byVisit.set(message.visit_id, [message]);
  }
  const threads: ChatThread<M>[] = [];
  for (const visit of visits) {
    const list = byVisit.get(visit.id);
    if (!list?.length) continue;
    const sorted = [...list].sort(byTime);
    threads.push({
      visit_id: visit.id,
      table_id: visit.table_id,
      table_label: visit.table_label,
      messages: sorted,
      last_at: sorted[sorted.length - 1].created_at,
      unread: sorted.filter((m) => m.sender === "customer" && m.read_by_staff_at === null).length,
    });
  }
  return threads.sort(
    (a, b) =>
      Date.parse(b.last_at) - Date.parse(a.last_at) ||
      a.table_label.localeCompare(b.table_label, "en", { numeric: true }),
  );
}

// Requests strip (K-07): oldest first, so the table that has waited longest leads.
export function sortRequests<T extends { id: string; created_at: string }>(requests: T[]): T[] {
  return [...requests].sort(byTime);
}

// Sound detection for anything new: `seen` holds every id already known.
// Only candidates that were never seen are fresh, so refetches, reconnects and
// items that were already there at shift start never sound twice. Every id is
// remembered, even when it is not a candidate (a staff message never rings).
export function detectNew<T extends { id: string }>(
  seen: ReadonlySet<string>,
  items: T[],
  isCandidate: (item: T) => boolean = () => true,
): { fresh: string[]; seen: Set<string> } {
  const next = new Set(seen);
  const fresh: string[] = [];
  for (const item of items) {
    if (next.has(item.id)) continue;
    next.add(item.id);
    if (isCandidate(item)) fresh.push(item.id);
  }
  return { fresh, seen: next };
}
