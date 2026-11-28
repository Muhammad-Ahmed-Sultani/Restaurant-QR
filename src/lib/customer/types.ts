// Shapes returned by the customer API (/api/t/[token]/...). Types only, safe
// to import from client components.
import type { OrderStatus } from "@/lib/order-status";
import type { RequestType, Sender } from "@/lib/service-board";

export type PublicRestaurant = {
  name: string;
  currency_symbol: string;
};

export type PublicSettings = {
  order_notes_enabled: boolean;
  customer_can_cancel_order: boolean;
  payment_note: string;
  chat_enabled: boolean;
  call_waiter_enabled: boolean;
  request_bill_enabled: boolean;
};

export type MenuItem = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
};

export type MenuCategory = { id: string; name: string; items: MenuItem[] };

export type MenuResponse = {
  restaurant: PublicRestaurant;
  settings: PublicSettings;
  table: { label: string };
  categories: MenuCategory[];
};

export type CustomerOrderItem = { id: string; name: string; price: number; quantity: number };

export type CustomerOrder = {
  id: string;
  status: OrderStatus;
  note: string | null;
  total: number;
  created_at: string;
  accepted_at: string | null;
  ready_at: string | null;
  served_at: string | null;
  items: CustomerOrderItem[];
};

// C-13: the printed bill of a visit (its digital bill is /b/{token}).
export type BillRef = { token: string; ref_no: number; printed_at: string };

export type OrdersResponse = {
  /** The table's open visit, or null. The phone remembers it to find its bill after the table closes. */
  visit_id: string | null;
  /** Set once the counter printed this visit's bill. */
  bill: BillRef | null;
  orders: CustomerOrder[];
  bill_total: number;
  settings: PublicSettings & { overdue_grace_minutes: number };
  server_now: string;
};

export type PlaceOrderResponse = { order: CustomerOrder };

// Chat (C-10). "customer" = anyone at the table ("You" on the phone).
export type ChatMessage = {
  id: string;
  sender: Sender;
  body: string;
  created_at: string;
  read_by_customer_at: string | null;
};

export type MessagesResponse = { messages: ChatMessage[] };
export type SendMessageResponse = { message: ChatMessage };

// Waiter / bill requests (C-11): the open one of each type, or null.
export type OpenRequest = { id: string; type: RequestType; created_at: string };
export type RequestsResponse = { requests: Record<RequestType, OpenRequest | null> };
export type CreateRequestResponse = { request: OpenRequest; created: boolean };

export type ApiError = { error: string; unavailable_ids?: string[] };

// GET /api/t/{token}/bill?visit={id}: how a visit this phone was part of
// ended (SRS 8.1). `found` is false for an id that is not a visit of this table.
export type VisitEndResponse = { found: boolean; closed: boolean; bill: BillRef | null; served: boolean };

// The digital bill page and its JSON (/b/{token}, /api/b/{token}). Only this
// one bill: no ids, no other orders, no settings beyond what it shows.
export type DigitalBill = {
  restaurant: { name: string; slug: string; currency_symbol: string; address: string; phone: string };
  ref_no: number;
  table_label: string;
  status: "open" | "closed";
  /** "27 Nov 2026" and "9:05 pm" in the restaurant's time zone. */
  date: string;
  time: string;
  lines: { name: string; price: number; quantity: number; amount: number }[];
  total: number;
  item_count: number;
  payment_note: string;
  /** Review and social buttons that are switched on and filled, in order. */
  links: { kind: "google_review" | "instagram" | "tiktok" | "facebook" | "website"; label: string; url: string }[];
};
