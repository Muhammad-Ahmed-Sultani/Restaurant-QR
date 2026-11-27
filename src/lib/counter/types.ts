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

export type OpenOrderRef = { id: string; status: OrderStatus; total: number; summary: string };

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
