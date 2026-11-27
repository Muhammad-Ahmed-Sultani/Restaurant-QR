// Counter alarms (SRS K-03, K-05, K-07, K-08, section 9.4). Pure: no clock,
// no audio. The dashboard computes what is ringing from the current state on
// every tick, so an alarm follows the state, not a one-time event:
//   new      repeats while any order is pending          (stops: Accept, Reject)
//   late     repeats while any accepted order is overdue (stops: Served, Cancel, add time)
//   service  repeats while any waiter/bill request is open (stops: Seen)
//   chat     one soft sound per batch of new customer messages, never repeated
// Anything resolved elsewhere (another screen, the customer, Close table)
// disappears from the state and stops ringing by itself.
// Tested in alarms.test.ts.
import { isOverdue } from "@/lib/counter-board";
import type { CounterOrder } from "@/lib/counter/types";

export type AlarmKind = "new" | "late" | "service";
export type SoundKind = AlarmKind | "chat";

/** When two alarms are due at once, the earlier one here goes first. */
export const ALARM_KINDS: readonly AlarmKind[] = ["new", "late", "service"];

/** Each active alarm sounds again this long after it last started. */
export const REPEAT_MS = 4_000;
/** Silence between two sounds, so they never run into each other. */
export const GAP_MS = 700;

export type AlarmCauses = Record<AlarmKind, string[]>;

/**
 * The orders and requests that make each alarm ring. `handling` holds ids
 * whose button was just tapped: the alarm stops at the tap, and comes back
 * if the action fails (the id leaves `handling` and the state still has it).
 */
export function alarmCauses(
  state: { orders: Pick<CounterOrder, "id" | "status" | "ready_at">[]; requests: { id: string }[] },
  now: number,
  handling: ReadonlySet<string> = new Set(),
): AlarmCauses {
  const open = (id: string) => !handling.has(id);
  return {
    new: state.orders.filter((o) => o.status === "pending" && open(o.id)).map((o) => o.id),
    late: state.orders.filter((o) => isOverdue(o, now) && open(o.id)).map((o) => o.id),
    service: state.requests.filter((r) => open(r.id)).map((r) => r.id),
  };
}

export function activeAlarms(causes: AlarmCauses): Set<AlarmKind> {
  return new Set(ALARM_KINDS.filter((kind) => causes[kind].length > 0));
}

// ---------------------------------------------------------------------------
// Sound scheduling. One sound at a time. Rules, in order:
//   1. Nothing starts while a sound (plus GAP_MS) is still playing.
//   2. An alarm that just became active is heard next, before any repeat.
//   3. Then a waiting chat sound (once).
//   4. Then the active alarm that has waited longest since it last sounded,
//      once REPEAT_MS has passed. So several alarms take turns; none hides
//      another.
// An alarm that stops is forgotten: if it comes back, it counts as new again.

export type Scheduler = {
  /** No sound may start before this time. */
  busyUntil: number;
  /** When each active alarm last started. Missing = not heard since it became active. */
  lastPlayed: Partial<Record<AlarmKind, number>>;
  chatWaiting: boolean;
};

export const idleScheduler = (): Scheduler => ({ busyUntil: 0, lastPlayed: {}, chatWaiting: false });

/** A new customer message arrived: one chat sound, at the next free moment. */
export const queueChat = (state: Scheduler): Scheduler => ({ ...state, chatWaiting: true });

/** The sound that was playing was cut short (its alarm stopped): free the slot soon. */
export function interrupted(state: Scheduler, now: number): Scheduler {
  return { ...state, busyUntil: Math.min(state.busyUntil, now + 150) };
}

export function nextSound(
  state: Scheduler,
  active: ReadonlySet<AlarmKind>,
  now: number,
  durationMs: Record<SoundKind, number>,
): { sound: SoundKind | null; state: Scheduler } {
  const lastPlayed: Scheduler["lastPlayed"] = {};
  for (const kind of ALARM_KINDS) {
    const at = state.lastPlayed[kind];
    if (active.has(kind) && at !== undefined) lastPlayed[kind] = at;
  }
  const kept: Scheduler = { ...state, lastPlayed };
  if (now < state.busyUntil) return { sound: null, state: kept };

  const play = (sound: SoundKind): { sound: SoundKind; state: Scheduler } => ({
    sound,
    state: {
      busyUntil: now + durationMs[sound] + GAP_MS,
      lastPlayed: sound === "chat" ? lastPlayed : { ...lastPlayed, [sound]: now },
      chatWaiting: sound === "chat" ? false : kept.chatWaiting,
    },
  });

  const fresh = ALARM_KINDS.find((kind) => active.has(kind) && lastPlayed[kind] === undefined);
  if (fresh) return play(fresh);
  if (kept.chatWaiting) return play("chat");

  let due: AlarmKind | null = null;
  for (const kind of ALARM_KINDS) {
    const at = lastPlayed[kind];
    if (at === undefined || now - at < REPEAT_MS) continue;
    if (due === null || at < (lastPlayed[due] ?? Infinity)) due = kind;
  }
  return due ? play(due) : { sound: null, state: kept };
}

/** Plain-English summary for the muted warning and Start shift: "3 new orders, 1 late order, 2 requests". */
export function waitingSummary(causes: AlarmCauses): string {
  const parts: string[] = [];
  const add = (n: number, one: string, many: string) => n > 0 && parts.push(`${n} ${n === 1 ? one : many}`);
  add(causes.new.length, "new order", "new orders");
  add(causes.late.length, "late order", "late orders");
  add(causes.service.length, "waiter or bill request", "waiter or bill requests");
  return parts.join(", ");
}
