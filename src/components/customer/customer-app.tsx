"use client";

import { Banknote, Check, ConciergeBell, MessageCircle, ReceiptText, UtensilsCrossed } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { cn } from "cn";
import { formatPrice } from "@/lib/format";
import type { ApiError, MenuResponse, PlaceOrderResponse } from "@/lib/customer/types";
import type { RequestType } from "@/lib/service-board";
import { RestaurantMark } from "./bits";
import { BRAND_SCOPE, brandStyle } from "./brand";
import { CartSheet } from "./cart-sheet";
import { ChatComposer, ChatView } from "./chat-view";
import { MenuView } from "./menu-view";
import { OrdersView } from "./orders-view";
import { useCart } from "./use-cart";
import { useKeyboardInset } from "./use-keyboard-inset";
import { useOrders } from "./use-orders";
import { NETWORK_ERROR, useService } from "./use-service";
import { useTableChannel } from "./use-table-channel";

type Tab = "menu" | "orders" | "chat";

const REQUESTS: Record<RequestType, { label: string; ask: string; open: string; again: string; icon: ReactNode }> = {
  waiter: {
    label: "Waiter",
    ask: "Call a waiter",
    open: "A waiter is on the way",
    again: "A waiter is already on the way.",
    icon: <ConciergeBell className="size-5" aria-hidden />,
  },
  bill: {
    label: "Bill",
    ask: "Request the bill",
    open: "Your bill is on the way",
    again: "Your bill is already on the way.",
    icon: <Banknote className="size-5" aria-hidden />,
  },
};

const toBottom = (behavior: ScrollBehavior = "auto") =>
  window.scrollTo({ top: document.documentElement.scrollHeight, behavior });

export function CustomerApp({ token, initialMenu }: { token: string; initialMenu: MenuResponse }) {
  const [menu, setMenu] = useState(initialMenu);
  const [tab, setTab] = useState<Tab>("menu");
  const [cartOpen, setCartOpen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [pageVisible, setPageVisible] = useState(true);
  const [stackHeight, setStackHeight] = useState(80);
  const [chatDraft, setChatDraft] = useState("");
  const placingRef = useRef(false);
  const menuScroll = useRef(0);
  const stack = useRef<HTMLDivElement>(null);

  const cart = useCart(token, menu);
  const orders = useOrders(token);
  const { restaurant, settings, table } = menu;
  // Switches as of the last orders poll (every 5 s), so a switch turned off in
  // the admin panel disappears here without a reload.
  const live = orders.data?.settings ?? settings;
  const service = useService(token, {
    chat: live.chat_enabled,
    waiter: live.call_waiter_enabled,
    bill: live.request_bill_enabled,
  });
  const brand = useMemo(() => brandStyle(restaurant.primary_color), [restaurant.primary_color]);
  const currency = restaurant.currency_symbol;
  const keyboard = useKeyboardInset();

  // One Realtime "refresh" subscription for the page: orders, chat and requests.
  const refreshOrders = orders.refresh;
  const refreshService = service.refresh;
  const refreshAll = useCallback(() => {
    void refreshOrders();
    void refreshService();
  }, [refreshOrders, refreshService]);
  useTableChannel(token, refreshAll);

  const reloadMenu = useCallback(async () => {
    try {
      const response = await fetch(`/api/t/${token}/menu`, { cache: "no-store" });
      if (response.ok) setMenu((await response.json()) as MenuResponse);
    } catch {
      // Keep the current menu; the next visit to the page tries again.
    }
  }, [token]);

  // Fresh menu when the customer comes back to the page (items may have sold out).
  useEffect(() => {
    const onVisible = () => {
      setPageVisible(document.visibilityState === "visible");
      if (document.visibilityState === "visible") void reloadMenu();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [reloadMenu]);

  // The fixed bottom stack (request lines, cart bar or chat input, tabs)
  // changes height; the page keeps exactly that much room below its content.
  useEffect(() => {
    const element = stack.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setStackHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // A switched-off chat is not shown, even if its tab was open.
  const view: Tab = tab === "chat" && !live.chat_enabled ? "menu" : tab;

  const switchTab = useCallback(
    (next: Tab) => {
      if (next === view) {
        if (next === "chat") toBottom("smooth");
        else window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      if (view === "menu") menuScroll.current = window.scrollY;
      setTab(next);
      requestAnimationFrame(() => {
        if (next === "chat") toBottom();
        else window.scrollTo({ top: next === "menu" ? menuScroll.current : 0 });
      });
    },
    [view],
  );

  // Chat on screen: the restaurant's replies count as read (C-10), and new
  // messages scroll into view.
  const chatOnScreen = view === "chat" && pageVisible;
  const { unread, markRead } = service;
  useEffect(() => {
    if (chatOnScreen && unread > 0) void markRead();
  }, [chatOnScreen, unread, markRead]);
  const messageCount = service.messages?.length ?? 0;
  useEffect(() => {
    if (view !== "chat" || messageCount === 0) return;
    const frame = requestAnimationFrame(() => toBottom("smooth"));
    return () => cancelAnimationFrame(frame);
  }, [view, messageCount]);

  const { request } = service;
  const requestService = useCallback(
    async (type: RequestType) => {
      const result = await request(type);
      if (!result) return;
      if ("error" in result) toast.error(result.error);
      else if (!result.created) toast.info(REQUESTS[type].again);
    },
    [request],
  );

  const placeOrder = useCallback(async () => {
    if (placingRef.current || cart.lines.length === 0) return; // double-tap guard
    placingRef.current = true;
    setPlacing(true);
    setPlaceError(null);
    try {
      const response = await fetch(`/api/t/${token}/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart.lines.map((l) => ({ menu_item_id: l.item.id, quantity: l.quantity })),
          note: settings.order_notes_enabled ? cart.note : undefined,
        }),
      });
      const body = (await response.json().catch(() => null)) as (PlaceOrderResponse & ApiError) | null;
      if (!response.ok || !body?.order) {
        if (response.status === 409 && body?.unavailable_ids?.length) {
          const names = cart.lines
            .filter((l) => body.unavailable_ids!.includes(l.item.id))
            .map((l) => l.item.name)
            .join(", ");
          cart.removeIds(body.unavailable_ids);
          void reloadMenu();
          setPlaceError(
            `${names || "Some items"} just sold out and ${names.includes(",") ? "were" : "was"} removed. Check your order and place it again.`,
          );
        } else {
          setPlaceError(body?.error ?? NETWORK_ERROR);
        }
        return;
      }
      cart.clear();
      orders.addOrder(body.order);
      void orders.refresh();
      setCartOpen(false);
      setTab("orders");
      window.scrollTo({ top: 0 });
      toast.success("Order placed. The restaurant will confirm it shortly.");
    } catch {
      setPlaceError(NETWORK_ERROR);
    } finally {
      placingRef.current = false;
      setPlacing(false);
    }
  }, [cart, orders, reloadMenu, settings.order_notes_enabled, token]);

  const cancelOrder = useCallback(
    async (orderId: string) => {
      try {
        const response = await fetch(`/api/t/${token}/orders/${orderId}/cancel`, { method: "POST" });
        const body = (await response.json().catch(() => null)) as ApiError | null;
        if (response.ok) toast.success("Order cancelled.");
        else toast.error(body?.error ?? "Couldn't cancel the order. Please ask the staff.");
      } catch {
        toast.error(NETWORK_ERROR);
      }
      void orders.refresh();
    },
    [orders, token],
  );

  const activeOrders = orders.data?.orders.filter((o) => o.status === "pending" || o.status === "accepted").length ?? 0;
  const showCartBar = view === "menu" && cart.count > 0;
  // C-11: each button only when its switch is on.
  const actions = (["waiter", "bill"] as const).filter((type) =>
    type === "waiter" ? live.call_waiter_enabled : live.request_bill_enabled,
  );
  const openRequests = actions.filter((type) => service.requests[type] !== null);
  const columns = 2 + (live.chat_enabled ? 1 : 0) + actions.length;

  return (
    <div style={brand} className={`${BRAND_SCOPE} mx-auto flex w-full max-w-md flex-1 flex-col`}>
      <header className="flex items-center gap-3 px-4 pt-6 pb-3">
        <RestaurantMark logo={restaurant.logo_url} name={restaurant.name} />
        <div className="min-w-0">
          <p className="font-display truncate text-[1.375rem] leading-tight font-bold tracking-tight">{restaurant.name}</p>
          <p className="mt-0.5 text-sm font-medium text-(--brand)">Table {table.label}</p>
        </div>
      </header>

      <main className="flex-1" style={{ paddingBottom: stackHeight + keyboard + 16 }}>
        <div hidden={view !== "menu"}>
          <MenuView categories={menu.categories} currency={currency} cart={cart} visible={view === "menu"} />
        </div>
        <div hidden={view !== "orders"}>
          <OrdersView
            data={orders.data}
            failed={orders.failed}
            now={orders.now}
            currency={currency}
            tableLabel={table.label}
            brand={brand}
            onRetry={() => void orders.refresh()}
            onOrderMore={() => switchTab("menu")}
            onCancel={cancelOrder}
          />
        </div>
        {live.chat_enabled && (
          <div hidden={view !== "chat"}>
            <ChatView
              messages={service.messages}
              failed={service.failed}
              restaurantName={restaurant.name}
              tableLabel={table.label}
            />
          </div>
        )}
      </main>

      {/* Fixed bottom stack. It moves up with the iOS keyboard (keyboard inset). */}
      <div ref={stack} className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md" style={{ bottom: keyboard }}>
        {openRequests.length > 0 && (
          <ul className="space-y-1.5 px-3 pb-2" aria-label="Your requests">
            {openRequests.map((type) => (
              <li
                key={type}
                role="status"
                className="animate-in fade-in slide-in-from-bottom-2 flex items-center gap-2.5 rounded-xl bg-(--diner-ink) px-3.5 py-2.5 text-sm font-medium text-white shadow-lg shadow-black/20 duration-200"
              >
                <span className="relative grid size-6 shrink-0 place-items-center [&_svg]:size-4">
                  <span className="absolute inset-0 animate-ping rounded-full bg-white/20" aria-hidden />
                  {REQUESTS[type].icon}
                </span>
                {REQUESTS[type].open}
              </li>
            ))}
          </ul>
        )}

        {showCartBar && (
          <div className="animate-in fade-in slide-in-from-bottom-3 px-3 pb-2 duration-200">
            <button
              type="button"
              onClick={() => {
                setPlaceError(null);
                setCartOpen(true);
              }}
              className="flex h-14 w-full items-center gap-3 rounded-2xl bg-(--brand) pr-4 pl-3 text-(--brand-fg) shadow-xl shadow-black/20 transition active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--brand)"
            >
              <span className="grid h-9 min-w-9 place-items-center rounded-xl bg-white/20 px-2 font-semibold tabular-nums">
                {cart.count}
              </span>
              <span className="flex-1 text-left font-semibold">View cart</span>
              <span className="font-display text-lg font-semibold tabular-nums">{formatPrice(currency, cart.total)}</span>
            </button>
          </div>
        )}

        {view === "chat" && <ChatComposer text={chatDraft} setText={setChatDraft} onSend={service.send} />}

        <nav
          aria-label="Sections"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
          className="grid border-t border-(--diner-rule) bg-(--diner-card)/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
        >
          <TabButton active={view === "menu"} onClick={() => switchTab("menu")} icon={<UtensilsCrossed className="size-5" aria-hidden />}>
            Menu
          </TabButton>
          <TabButton active={view === "orders"} onClick={() => switchTab("orders")} icon={<ReceiptText className="size-5" aria-hidden />}>
            Orders
            {activeOrders > 0 && <TabBadge label="active">{activeOrders}</TabBadge>}
          </TabButton>
          {live.chat_enabled && (
            <TabButton active={view === "chat"} onClick={() => switchTab("chat")} icon={<MessageCircle className="size-5" aria-hidden />}>
              Chat
              {service.unread > 0 && (
                <TabBadge label="unread" alert>
                  {service.unread}
                </TabBadge>
              )}
            </TabButton>
          )}
          {actions.map((type, i) => {
            const open = service.requests[type] !== null;
            const busy = service.requesting === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => void requestService(type)}
                disabled={busy}
                aria-label={open ? REQUESTS[type].open : REQUESTS[type].ask}
                className={cn(
                  "group relative flex h-16 flex-col items-center justify-center gap-1 text-xs font-semibold focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-(--brand)",
                  i === 0 && "border-l border-(--diner-rule)",
                )}
              >
                <span
                  className={cn(
                    "relative grid h-8 w-11 place-items-center rounded-full transition group-active:scale-95",
                    open ? "bg-(--brand) text-(--brand-fg)" : "bg-(--brand-soft) text-(--brand)",
                    busy && "animate-pulse",
                  )}
                >
                  {REQUESTS[type].icon}
                  {open && (
                    <span className="absolute -top-1 -right-1 grid size-4 place-items-center rounded-full bg-(--diner-card) text-(--brand) ring-2 ring-(--diner-card)">
                      <Check className="size-3" strokeWidth={3} aria-hidden />
                    </span>
                  )}
                </span>
                <span className={open ? "text-(--brand)" : "text-(--diner-ink)"}>{REQUESTS[type].label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <CartSheet
        open={cartOpen}
        onOpenChange={setCartOpen}
        cart={cart}
        currency={currency}
        tableLabel={table.label}
        notesEnabled={settings.order_notes_enabled}
        placing={placing}
        error={placeError}
        onPlaceOrder={placeOrder}
        brand={brand}
      />
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-(--brand)",
        active ? "text-(--brand)" : "text-(--diner-muted)",
      )}
    >
      {icon}
      {children}
    </button>
  );
}

function TabBadge({ children, label, alert = false }: { children: ReactNode; label: string; alert?: boolean }) {
  return (
    <span
      className={cn(
        "absolute top-1.5 left-[calc(50%+0.5rem)] grid h-5 min-w-5 place-items-center rounded-full px-1 text-[0.6875rem] font-bold tabular-nums",
        alert ? "bg-red-600 text-white" : "bg-(--brand) text-(--brand-fg)",
      )}
    >
      {children}
      <span className="sr-only"> {label}</span>
    </span>
  );
}
