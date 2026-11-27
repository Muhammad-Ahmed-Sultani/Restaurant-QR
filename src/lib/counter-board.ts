// Pure counter dashboard logic (SRS 9.2, 9.4, K-03 ... K-06). No clock access:
// callers pass `now` (server-corrected). Tested in counter-board.test.ts.
import type { CounterOrder, CounterVisit } from "@/lib/counter/types";
import { detectNew } from "@/lib/service-board";

const SECOND = 1_000;
const MINUTE = 60 * SECOND;

type Timed = Pick<CounterOrder, "status" | "ready_at">;

const time = (iso: string | null) => (iso ? Date.parse(iso) : NaN);

// Overdue = accepted and the server clock is past ready_at (SRS 9.4).
export function isOverdue(order: Timed, now: number): boolean {
  const ready = time(order.ready_at);
  return order.status === "accepted" && !Number.isNaN(ready) && now > ready;
}

// Milliseconds until ready_at (negative once late). NaN without a ready_at.
export function remainingMs(order: Pick<CounterOrder, "ready_at">, now: number): number {
  return time(order.ready_at) - now;
}

// "m:ss", or "h:mm:ss" from one hour. Absolute value; callers show late/left.
// Rounds up while counting down so the clock reads 0:00 only at the deadline.
export function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, ms >= 0 ? Math.ceil(ms / SECOND) : Math.floor(-ms / SECOND));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

// Time since an order was placed: "just now", "4 min", "1 h 05 min".
export function formatSince(createdAt: string, now: number): string {
  const minutes = Math.floor((now - Date.parse(createdAt)) / MINUTE);
  if (!(minutes >= 1)) return "just now";
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
}

// New orders: oldest first, so the table that has waited longest is on top.
export function newOrders<T extends CounterOrder>(orders: T[]): T[] {
  return orders
    .filter((o) => o.status === "pending")
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id));
}

// In progress: overdue first (the latest one on top), then by ready time.
export function inProgress<T extends CounterOrder>(orders: T[], now: number): T[] {
  return orders
    .filter((o) => o.status === "accepted")
    .sort((a, b) => {
      const lateA = isOverdue(a, now);
      const lateB = isOverdue(b, now);
      if (lateA !== lateB) return lateA ? -1 : 1;
      const readyA = time(a.ready_at);
      const readyB = time(b.ready_at);
      if (readyA !== readyB) return (Number.isNaN(readyA) ? Infinity : readyA) - (Number.isNaN(readyB) ? Infinity : readyB);
      return a.id.localeCompare(b.id);
    });
}

// Orders that count towards the bill (SRS 8: not cancelled, not rejected).
export const isBillable = (o: Pick<CounterOrder, "status">) => o.status !== "cancelled" && o.status !== "rejected";

// Sum in cents to avoid floating point drift, returned in currency units.
export function billTotal(orders: Pick<CounterOrder, "status" | "total">[]): number {
  return orders.filter(isBillable).reduce((sum, o) => sum + Math.round(o.total * 100), 0) / 100;
}

export type VisitSummary<T extends CounterOrder = CounterOrder> = CounterVisit & {
  /** Orders that count (not cancelled or rejected), oldest first. */
  orders: T[];
  served: T[];
  /** Pending or accepted: Close table must confirm cancelling these. */
  unserved: T[];
  total: number;
};

// One summary per open visit, ordered by table label ("T2" before "T10").
export function visitSummaries<T extends CounterOrder>(visits: CounterVisit[], orders: T[]): VisitSummary<T>[] {
  return visits
    .map((visit) => {
      const mine = orders
        .filter((o) => o.visit_id === visit.id && isBillable(o))
        .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
      return {
        ...visit,
        orders: mine,
        served: mine.filter((o) => o.status === "served"),
        unserved: mine.filter((o) => o.status === "pending" || o.status === "accepted"),
        total: billTotal(mine),
      };
    })
    .sort((a, b) => a.table_label.localeCompare(b.table_label, "en", { numeric: true }));
}

// New-order detection for the sound. `seen` holds every order id already known.
// Only pending orders that were never seen are fresh: refetches, reconnects and
// orders that were already there (baseline) never count twice.
export function detectNewPending(
  seen: ReadonlySet<string>,
  orders: Pick<CounterOrder, "id" | "status">[],
): { fresh: string[]; seen: Set<string> } {
  return detectNew(seen, orders, (order) => order.status === "pending");
}

// Orders that were pending last time and have now been cancelled by the customer.
export function detectCustomerCancels<T extends Pick<CounterOrder, "id" | "status" | "cancelled_by">>(
  previous: Pick<CounterOrder, "id" | "status">[],
  next: T[],
): T[] {
  const wasPending = new Set(previous.filter((o) => o.status === "pending").map((o) => o.id));
  return next.filter((o) => wasPending.has(o.id) && o.status === "cancelled" && o.cancelled_by === "customer");
}

// Accept: ready_at = accepted_at + minutes (SRS 9.2).
export function readyAtFor(acceptedAt: Date, minutes: number): Date {
  return new Date(acceptedAt.getTime() + minutes * MINUTE);
}

// Add time (SRS 9.2): +2, +5, +10 or any whole minutes from 1 to 240.
export const ADD_TIME_PRESETS = [2, 5, 10] as const;
export const MINUTES_MIN = 1;
export const MINUTES_MAX = 240;

/** Whole minutes from 1 to 240 (typed text or a number), or null. */
export function parseMinutes(value: string | number): number | null {
  const text = String(value).trim();
  if (!/^\d{1,3}$/.test(text)) return null;
  const minutes = Number(text);
  return minutes >= MINUTES_MIN && minutes <= MINUTES_MAX ? minutes : null;
}

// New ready time = the later of `now` (server clock) and the current ready
// time, plus the minutes. So adding time to a late order counts from now, and
// an order that is still on time simply gets longer.
export function addedReadyAt(readyAt: string, minutes: number, now: Date): Date {
  return new Date(Math.max(now.getTime(), Date.parse(readyAt)) + minutes * MINUTE);
}
