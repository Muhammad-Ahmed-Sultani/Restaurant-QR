// Shapes shared by the counter API, server actions and dashboard. Types only,
// safe to import from client components.
import type { OrderStatus } from "@/lib/order-status";
import type { RequestType, Sender } from "@/lib/service-board";

export type CounterOrderItem = { id: string; name: string; price: number; quantity: number };

export type CounterOrder = {
  id: string;
  visit_id: string;
  table_id: string;
  table_label: string;
  status: OrderStatus;
  note: string | null;
  total: number;
  created_at: string;
  accepted_at: string | null;
  ready_at: string | null;
  served_at: string | null;
  cancelled_by: "customer" | "staff" | null;
  items: CounterOrderItem[];
};

export type CounterVisit = { id: string; table_id: string; table_label: string; opened_at: string };

export type CounterRestaurant = {
  id: string;
  name: string;
  /** Selects the brand folder (src/brands). */
  slug: string;
  currency_symbol: string;
};

// K-08: messages of open visits. read_by_staff_at = null means unread (customer messages).
export type CounterMessage = {
  id: string;
  visit_id: string;
  sender: Sender;
  body: string;
  created_at: string;
  read_by_staff_at: string | null;
};

// K-07: an open waiter or bill request.
export type CounterRequest = {
  id: string;
  visit_id: string;
  table_id: string;
  table_label: string;
  type: RequestType;
  created_at: string;
};

// Feature switches the counter honours (SRS 6): off = not shown, actions rejected.
export type CounterFeatures = { chat: boolean; waiter: boolean; bill: boolean };

// Everything the dashboard shows. `orders` = every order of an open visit plus
// any pending/accepted order elsewhere (so nothing unserved can hide).
export type CounterState = {
  restaurant: CounterRestaurant;
  wait_time_presets: number[];
  visits: CounterVisit[];
  orders: CounterOrder[];
  features: CounterFeatures;
  /** Open requests of the enabled types (empty when both are off). */
  requests: CounterRequest[];
  /** Every message of an open visit (empty when chat is off). */
  messages: CounterMessage[];
  server_now: string;
};

export type OpenOrderRef = { id: string; ref_no?: number; status: OrderStatus; total: number; summary: string };

// K-11 / K-12: a bill as the counter prints it. Lines come from the order
// line price snapshots in the database; identical items at the same price are
// one line (src/lib/bill.ts).
export type PrintableBill = {
  visit_id: string;
  ref_no: number;
  status: "open" | "closed";
  table_label: string;
  /** Server time the bill was made (printed on the receipt). */
  printed_at: string;
  lines: { name: string; price: number; quantity: number; amount: number }[];
  total: number;
  item_count: number;
  /** The orders on this bill: "Close this table?" checks the table still has exactly these. */
  order_ids: string[];
  /** Orders on the bill that are not served yet. */
  unserved: OpenOrderRef[];
  restaurant: { name: string; currency_symbol: string; address: string; phone: string; timezone: string };
  /** The digital bill (receipt QR), or null while the bill has never been printed. */
  url: string | null;
};

// Result of the bill actions (print, find, close after print).
//   unserved     -> Print needs the warning for these orders first (full, current list)
//   bill_changed -> the table's orders changed after printing: not closed
//   not_found    -> no such bill in this restaurant
export type BillFailure =
  | { ok: false; code: "session" | "invalid" | "conflict" | "not_found" | "error"; error: string }
  | { ok: false; code: "unserved"; error: string; unserved: OpenOrderRef[] }
  | { ok: false; code: "bill_changed"; error: string; added: OpenOrderRef[]; removed: OpenOrderRef[] };
export type BillResult = { ok: true; bill: PrintableBill } | BillFailure;
export type CloseBilledResult = { ok: true; served: number } | BillFailure;

// Result of every counter server action.
//   session     -> not signed in (or not staff): go to /login
//   conflict    -> someone else changed the order first: show message, refetch
//   open_orders -> Close table needs confirmation for these orders (the full,
//                  current list: confirm again)
//   disabled    -> the feature is switched off for this restaurant
export type CounterResult =
  | { ok: true; ready_at?: string; cancelled?: number }
  | {
      ok: false;
      code: "session" | "invalid" | "conflict" | "open_orders" | "disabled" | "error";
      error: string;
      open_orders?: OpenOrderRef[];
    };
