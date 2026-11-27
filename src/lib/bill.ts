// Pure logic for printed and digital bills (SRS K-11, K-12, C-13): bill lines,
// totals, what changed since a bill was printed, bill numbers and the owner's
// review/social links. No Next.js or Supabase imports: unit tests and both the
// counter and the customer pages use it.

import type { OrderStatus } from "@/lib/order-status";

// --- bill snapshot (shape returned by public.bill_snapshot) ---------------------------

export type BillItem = { name: string; price: number; quantity: number };
export type BillOrder = { id: string; ref_no: number; status: OrderStatus; created_at: string; items: BillItem[] };
export type BillSnapshot = {
  visit_id: string;
  restaurant_id: string;
  ref_no: number;
  status: "open" | "closed";
  opened_at: string;
  closed_at: string | null;
  bill_token: string | null;
  bill_printed_at: string | null;
  table_label: string;
  /** Billable orders only (not cancelled or rejected), oldest first. */
  orders: BillOrder[];
};

/** One printed line: identical items at the same price are merged. */
export type BillLine = { name: string; price: number; quantity: number; amount: number };

const isBillable = (status: OrderStatus) => status !== "cancelled" && status !== "rejected";
export const isUnserved = (status: OrderStatus) => status === "pending" || status === "accepted";
const cents = (value: number) => Math.round(value * 100);

/** Raw database JSON -> typed snapshot (numbers as numbers). Throws on a wrong shape. */
export function parseBillSnapshot(value: unknown): BillSnapshot {
  if (typeof value !== "object" || value === null) throw new Error("No bill.");
  const v = value as Record<string, unknown>;
  const orders = Array.isArray(v.orders) ? v.orders : [];
  return {
    visit_id: String(v.visit_id),
    restaurant_id: String(v.restaurant_id),
    ref_no: Number(v.ref_no),
    status: v.status === "closed" ? "closed" : "open",
    opened_at: String(v.opened_at),
    closed_at: typeof v.closed_at === "string" ? v.closed_at : null,
    bill_token: typeof v.bill_token === "string" ? v.bill_token : null,
    bill_printed_at: typeof v.bill_printed_at === "string" ? v.bill_printed_at : null,
    table_label: String(v.table_label ?? "?"),
    orders: orders.map((o: Record<string, unknown>) => ({
      id: String(o.id),
      ref_no: Number(o.ref_no),
      status: String(o.status) as OrderStatus,
      created_at: String(o.created_at),
      items: (Array.isArray(o.items) ? o.items : []).map((i: Record<string, unknown>) => ({
        name: String(i.name),
        price: Number(i.price),
        quantity: Number(i.quantity),
      })),
    })),
  };
}

/**
 * Bill lines of the billable orders: the same item name at the same unit
 * price is one line (quantities added), in order of first appearance. The
 * same name at a different price stays a separate line. Amounts are summed in
 * cents so they never drift.
 */
export function mergeBillLines(orders: Pick<BillOrder, "status" | "items">[]): BillLine[] {
  const lines = new Map<string, { name: string; priceCents: number; quantity: number }>();
  for (const order of orders) {
    if (!isBillable(order.status)) continue;
    for (const item of order.items) {
      const priceCents = cents(item.price);
      const key = `${item.name}\u0000${priceCents}`;
      const line = lines.get(key);
      if (line) line.quantity += item.quantity;
      else lines.set(key, { name: item.name, priceCents, quantity: item.quantity });
    }
  }
  return [...lines.values()].map((l) => ({
    name: l.name,
    price: l.priceCents / 100,
    quantity: l.quantity,
    amount: (l.priceCents * l.quantity) / 100,
  }));
}

export function linesTotal(lines: Pick<BillLine, "price" | "quantity">[]): number {
  return lines.reduce((sum, l) => sum + cents(l.price) * l.quantity, 0) / 100;
}

export type Bill = {
  lines: BillLine[];
  total: number;
  /** Number of items (quantities added). */
  itemCount: number;
  /** The orders on the bill: what "Close this table?" checks against. */
  orderIds: string[];
  /** Orders on the bill that are not served yet (pending or accepted). */
  unserved: BillOrder[];
};

export function buildBill(snapshot: Pick<BillSnapshot, "orders">): Bill {
  const orders = snapshot.orders.filter((o) => isBillable(o.status));
  const lines = mergeBillLines(orders);
  return {
    lines,
    total: linesTotal(lines),
    itemCount: lines.reduce((n, l) => n + l.quantity, 0),
    orderIds: orders.map((o) => o.id),
    unserved: orders.filter((o) => isUnserved(o.status)),
  };
}

// --- close after print ------------------------------------------------------------------

/**
 * What changed since a bill was printed, from the table's current orders
 * (all statuses): `added` are billable orders that are not on the bill (a new
 * order), `removed` are orders on the bill that were cancelled or rejected
 * since. Same rule as public.close_visit_billed().
 */
export function billChanges<T extends { id: string; status: OrderStatus }>(
  billOrderIds: readonly string[],
  current: readonly T[],
): { added: T[]; removed: T[] } {
  const onBill = new Set(billOrderIds);
  return {
    added: current.filter((o) => isBillable(o.status) && !onBill.has(o.id)),
    removed: current.filter((o) => !isBillable(o.status) && onBill.has(o.id)),
  };
}

export type ClosePrompt =
  | { kind: "closed" } // the table is no longer open: nothing to ask
  | { kind: "changed"; added: number; removed: number }
  | { kind: "close"; markServed: number };

/**
 * "Close this table?" after the print window closed. `current` is the
 * table's orders now (null when the table is no longer open).
 */
export function closePrompt(
  bill: Pick<Bill, "orderIds">,
  current: readonly { id: string; status: OrderStatus }[] | null,
): ClosePrompt {
  if (current === null) return { kind: "closed" };
  const { added, removed } = billChanges(bill.orderIds, current);
  if (added.length > 0 || removed.length > 0) return { kind: "changed", added: added.length, removed: removed.length };
  const onBill = new Set(bill.orderIds);
  return { kind: "close", markServed: current.filter((o) => onBill.has(o.id) && isUnserved(o.status)).length };
}

// --- bill numbers ---------------------------------------------------------------------------

export const billRef = (n: number) => `B-${n}`;

/** "B-123", "b123", "B 123", "#123" or "123" (also with a scanner's line end) -> 123. */
export function parseBillNumber(input: string): number | null {
  const match = /^\s*(?:b\s*[-#]?|#)?\s*(\d{1,9})\s*$/i.exec(input);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isSafeInteger(n) && n >= 1 && n <= 2_147_483_647 ? n : null;
}

// --- digital bill token -----------------------------------------------------------------------

/** Same rule as the database check visits_bill_token_format. */
export const BILL_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,64}$/;

// --- review and social links (owner settings) -------------------------------------------------

export const LINK_KINDS = ["google_review", "instagram", "tiktok", "facebook", "website"] as const;
export type LinkKind = (typeof LINK_KINDS)[number];
export type LinkSetting = { url: string; enabled: boolean };
export type LinkSettings = Record<LinkKind, LinkSetting>;

export const LINK_LABEL: Record<LinkKind, string> = {
  google_review: "Google review",
  instagram: "Instagram",
  tiktok: "TikTok",
  facebook: "Facebook",
  website: "Website",
};

export const LINK_ERROR = "Enter a full web address starting with https:// or http://, for example https://instagram.com/yourplace.";

/** A web address the owner may link to: http or https only, with a host, no spaces. */
export function isWebLink(value: string): boolean {
  const text = value.trim();
  if (text === "" || /\s/.test(text) || !/^https?:\/\//i.test(text)) return false;
  try {
    const url = new URL(text);
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".") && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** Empty is allowed (no button); anything else must be a web link. */
export function linkError(value: string): string | null {
  return value.trim() === "" || isWebLink(value) ? null : LINK_ERROR;
}

/** The buttons the digital bill shows: switch on AND a valid link, in a fixed order. */
export function visibleLinks(links: Partial<Record<LinkKind, Partial<LinkSetting>>> | null | undefined) {
  return LINK_KINDS.flatMap((kind) => {
    const link = links?.[kind];
    const url = link?.url?.trim() ?? "";
    return link?.enabled === true && isWebLink(url) ? [{ kind, label: LINK_LABEL[kind], url }] : [];
  });
}

// --- receipt date and time ----------------------------------------------------------------------

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "27 Nov 2026" and "9:05 pm" in the restaurant's time zone (never the device's). */
export function receiptDateTime(instant: string | Date, timeZone: string): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(typeof instant === "string" ? new Date(instant) : instant);
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value ?? "0");
  const hour = get("hour") % 24;
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return {
    date: `${get("day")} ${MONTHS[get("month") - 1]} ${get("year")}`,
    time: `${twelve}:${String(get("minute")).padStart(2, "0")} ${hour < 12 ? "am" : "pm"}`,
  };
}
