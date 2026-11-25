// Shapes shared by the counter API, server actions and dashboard. Types only,
// safe to import from client components.
import type { OrderStatus } from "@/lib/order-status";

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
  logo_url: string | null;
  primary_color: string | null;
  currency_symbol: string;
};

// Everything the dashboard shows. `orders` = every order of an open visit plus
// any pending/accepted order elsewhere (so nothing unserved can hide).
export type CounterState = {
  restaurant: CounterRestaurant;
  wait_time_presets: number[];
  visits: CounterVisit[];
  orders: CounterOrder[];
  server_now: string;
};

export type OpenOrderRef = { id: string; status: OrderStatus; total: number; summary: string };

// Result of every counter server action.
//   session     -> not signed in (or not staff): go to /login
//   conflict    -> someone else changed the order first: show message, refetch
//   open_orders -> Close table needs confirmation for these orders
export type CounterResult =
  | { ok: true; ready_at?: string; cancelled?: number }
  | {
      ok: false;
      code: "session" | "invalid" | "conflict" | "open_orders" | "error";
      error: string;
      open_orders?: { id: string; status: OrderStatus }[];
    };
