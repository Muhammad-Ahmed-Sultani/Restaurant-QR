// Shapes returned by the customer API (/api/t/[token]/...). Types only, safe
// to import from client components.
import type { OrderStatus } from "@/lib/order-status";
import type { RequestType, Sender } from "@/lib/service-board";

export type PublicRestaurant = {
  name: string;
  logo_url: string | null;
  primary_color: string | null;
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

export type OrdersResponse = {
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
