// What the diner's phone shows around the end of a visit (SRS 8.1, C-13,
// C-14). Pure: no browser, no storage; src/components/customer/use-diner-visit.ts
// feeds it and keeps the result in localStorage per table QR.
//
//   "order"   the normal ordering page
//   "bill"    the table closed with a printed bill: the bill is on screen
//             (over the thank-you); closing it shows the thank-you
//   "thanks"  full-screen thank-you; only a new scan of the table QR leaves it
//
// The phone remembers the open visit it is part of (it saw it in the orders
// feed) and the orders it placed. When the feed stops showing that visit, the
// visit was closed; the server then says whether it had a printed bill and a
// served order. A phone that was never part of the visit never sees its end.
//
// Addresses (the page keeps the current one in the URL, see `addressFor`):
//   /t/{token}              a new scan of the table QR
//   /t/{token}?visit=on     this tab is in use (refresh, tab restored after sleep)
//   /t/{token}?visit=done   this tab's visit ended (refresh, Back and Forward
//                           keep the thank-you, also without storage)

export type BillRef = { token: string; ref_no: number; printed_at: string };

export type VisitMemory = {
  /** The open visit this phone is part of, or null. */
  visitId: string | null;
  /** That visit's printed bill, while the table is open. */
  bill: BillRef | null;
  /** printed_at of the bill this phone last showed (it opens by itself once per print). */
  shown: string | null;
  /** Orders placed from this phone (newest last). */
  own: string[];
  /** Set when this phone's visit ended with a bill or a served order. */
  ended: { visitId: string; bill: BillRef | null; billOpen: boolean } | null;
  /** Last change (ms); older memories are forgotten. */
  at: number;
};

/** What the orders feed says about the table right now. */
export type FeedView = { visitId: string | null; bill: BillRef | null; orderIds: string[] };

/** The server's answer about a visit that is no longer in the feed. null: not a visit of this table. */
export type VisitEnd = { closed: boolean; bill: BillRef | null; served: boolean } | null;

export type UrlState = "new" | "on" | "done";
export type DinerScreen = "order" | "bill" | "thanks";

export const KEEP_MS = 12 * 60 * 60 * 1000;
const OWN_MAX = 30;

export const emptyMemory = (now: number): VisitMemory => ({
  visitId: null,
  bill: null,
  shown: null,
  own: [],
  ended: null,
  at: now,
});

export function urlState(search: string): UrlState {
  const value = new URLSearchParams(search).get("visit");
  return value === "done" ? "done" : value === "on" ? "on" : "new";
}

/** The `visit` query value the address should carry for this screen. */
export const addressFor = (screen: DinerScreen): "on" | "done" => (screen === "order" ? "on" : "done");

export function dinerScreen(memory: VisitMemory): DinerScreen {
  if (!memory.ended) return "order";
  return memory.ended.bill && memory.ended.billOpen ? "bill" : "thanks";
}

/** A bill printed while the table is open, not yet shown on this phone: it opens by itself. */
export function billToOpen(memory: VisitMemory): BillRef | null {
  if (memory.ended || !memory.bill) return null;
  return memory.shown === memory.bill.printed_at ? null : memory.bill;
}

type Step = { memory: VisitMemory; clearCart: boolean };

/**
 * Page load. `stored` is what this phone remembered (null: nothing, expired
 * or unreadable). `scan` is true when the first feed must confirm that the
 * remembered visit is still open (a new scan): see applyFeed.
 */
export function startPage(stored: VisitMemory | null, url: UrlState, now: number): Step & { scan: boolean } {
  const memory = stored && now - stored.at <= KEEP_MS ? stored : null;
  if (url === "new") {
    // A new scan: an ended visit is over for good, with an empty cart.
    if (memory?.ended) return { memory: { ...emptyMemory(now), own: memory.own }, clearCart: true, scan: false };
    return { memory: memory ?? emptyMemory(now), clearCart: false, scan: memory?.visitId != null };
  }
  if (url === "done" && !memory?.ended) {
    // The address says this tab's visit ended, but storage has nothing
    // (blocked or cleared): keep the thank-you.
    const base = memory ?? emptyMemory(now);
    return {
      memory: { ...base, visitId: null, bill: null, ended: { visitId: base.visitId ?? "", bill: null, billOpen: false }, at: now },
      clearCart: false,
      scan: false,
    };
  }
  return { memory: memory ?? emptyMemory(now), clearCart: false, scan: false };
}

const join = (memory: VisitMemory, feed: FeedView, now: number): VisitMemory => ({
  visitId: feed.visitId,
  bill: feed.visitId ? feed.bill : null,
  shown: null,
  own: memory.own,
  ended: null,
  at: now,
});

const hasOwnOrder = (memory: VisitMemory, feed: FeedView) =>
  feed.visitId !== null && feed.orderIds.some((id) => memory.own.includes(id));

/**
 * A new orders feed. `check` is a visit id to ask the server about: the
 * phone's visit is no longer the open one. `scan`: first feed after a new scan.
 */
export function applyFeed(
  memory: VisitMemory,
  feed: FeedView,
  now: number,
  scan = false,
): Step & { check: string | null } {
  const none = { clearCart: false, check: null };
  if (scan && memory.visitId !== null && memory.visitId !== feed.visitId) {
    // New scan after the remembered visit ended unseen: start fresh.
    return { memory: join(memory, feed, now), clearCart: true, check: null };
  }
  if (memory.ended) {
    // Only this phone's own order in a newer visit brings it back to ordering.
    return hasOwnOrder(memory, feed) ? { memory: join(memory, feed, now), ...none } : { memory, ...none };
  }
  if (memory.visitId === null) {
    return feed.visitId ? { memory: join(memory, feed, now), ...none } : { memory, ...none };
  }
  if (memory.visitId === feed.visitId) {
    const same = memory.bill?.token === feed.bill?.token && memory.bill?.printed_at === feed.bill?.printed_at;
    return { memory: same ? memory : { ...memory, bill: feed.bill, at: now }, ...none };
  }
  // The phone's visit is not the open one any more: it was closed.
  if (hasOwnOrder(memory, feed)) return { memory: join(memory, feed, now), ...none };
  return { memory, clearCart: false, check: memory.visitId };
}

/** The server's answer about the phone's visit that left the feed. */
export function applyEnd(memory: VisitMemory, visitId: string, end: VisitEnd, now: number): Step {
  if (memory.ended || memory.visitId !== visitId) return { memory, clearCart: false };
  if (end && !end.closed) return { memory, clearCart: false }; // still open after all: the next feed says more
  const bill = end ? (end.bill ?? memory.bill) : null;
  if (end && (bill || end.served)) {
    return {
      memory: { ...memory, visitId: null, bill: null, ended: { visitId, bill, billOpen: bill !== null }, at: now },
      clearCart: true,
    };
  }
  // Nothing served and no bill (only a waiter call or chat, or only cancelled
  // orders), or not a visit of this table: the page simply carries on.
  return { memory: { ...memory, visitId: null, bill: null, shown: null, at: now }, clearCart: false };
}

/** The diner closed the bill. */
export function closeBill(memory: VisitMemory, now: number): VisitMemory {
  if (memory.ended) return memory.ended.billOpen ? { ...memory, ended: { ...memory.ended, billOpen: false }, at: now } : memory;
  if (memory.bill && memory.shown !== memory.bill.printed_at) return { ...memory, shown: memory.bill.printed_at, at: now };
  return memory;
}

/** This phone placed an order. */
export function rememberOrder(memory: VisitMemory, orderId: string, now: number): VisitMemory {
  if (memory.own.includes(orderId)) return memory;
  return { ...memory, own: [...memory.own, orderId].slice(-OWN_MAX), at: now };
}

/** Reads a stored value; anything malformed counts as nothing. */
export function parseMemory(value: unknown): VisitMemory | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const isBill = (b: unknown): b is BillRef =>
    !!b &&
    typeof b === "object" &&
    typeof (b as BillRef).token === "string" &&
    typeof (b as BillRef).ref_no === "number" &&
    typeof (b as BillRef).printed_at === "string";
  const visitId = typeof v.visitId === "string" ? v.visitId : null;
  const ended = v.ended as VisitMemory["ended"] | undefined;
  if (typeof v.at !== "number") return null;
  return {
    visitId,
    bill: isBill(v.bill) ? v.bill : null,
    shown: typeof v.shown === "string" ? v.shown : null,
    own: Array.isArray(v.own) ? v.own.filter((id): id is string => typeof id === "string").slice(-OWN_MAX) : [],
    ended:
      ended && typeof ended === "object" && typeof ended.visitId === "string"
        ? { visitId: ended.visitId, bill: isBill(ended.bill) ? ended.bill : null, billOpen: ended.billOpen === true }
        : null,
    at: v.at,
  };
}
