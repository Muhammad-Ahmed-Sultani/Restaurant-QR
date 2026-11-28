"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { ReceiptText } from "lucide-react";
import { toast } from "sonner";
import { cn } from "cn";
import type { BrandView } from "@/brands/types";
import type { ApiError, MenuResponse, PlaceOrderResponse } from "@/lib/customer/types";
import type { DinerScreen } from "@/lib/diner-visit";
import type { RequestType } from "@/lib/service-board";
import { BillSheet } from "./bill-sheet";
import { BrandProvider, FOCUS_RING, RestaurantLogo } from "./bits";
import { CartSheet } from "./cart-sheet";
import { DigitalBillSheet } from "./digital-bill-sheet";
import { ChatButton, ChatPanel } from "./chat-view";
import { MenuView } from "./menu-view";
import { Notice } from "./notice";
import { OrdersView } from "./orders-view";
import { REQUEST_TEXT, ServiceDock } from "./service-dock";
import { ThankYou } from "./thank-you";
import { useCart } from "./use-cart";
import { useKeyboardInset } from "./use-keyboard-inset";
import { useOrders } from "./use-orders";
import { NETWORK_ERROR, useService } from "./use-service";
import { useDinerVisit } from "./use-diner-visit";
import { useTableChannel } from "./use-table-channel";

type View = "menu" | "orders";
type NoticeState = { id: number; title: string; detail?: string };

// Keeps track of a height that changes (sticky bar, dock).
function useHeight<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T>(null);
  const [height, setHeight] = useState(fallback);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, height] as const;
}

// The diner's phone screen (SRS C-01 ... C-14). Layout, top to bottom: the
// restaurant header, a sticky Menu / Your orders switch, the view, and a fixed
// dock with the cart bar and the Call waiter / Request bill actions. Chat is a
// floating button that opens a full-screen panel. Once this phone's visit
// ended with a bill or a served order (SRS 8.1), the whole page is the
// thank-you instead (with the bill over it until the diner closes it).
export function CustomerApp({
  token,
  initialMenu,
  brand,
  initialScreen,
}: {
  token: string;
  initialMenu: MenuResponse;
  brand: BrandView;
  /** "thanks" when the address says this tab's visit ended (?visit=done). */
  initialScreen: DinerScreen;
}) {
  const [menu, setMenu] = useState(initialMenu);
  const [view, setView] = useState<View>("menu");
  const [cartOpen, setCartOpen] = useState(false);
  const [billOpen, setBillOpen] = useState(false);
  const [billError, setBillError] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [pageVisible, setPageVisible] = useState(true);
  const [chatDraft, setChatDraft] = useState("");
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const placingRef = useRef(false);
  const menuScroll = useRef(0);
  const [switchRef, switchHeight] = useHeight<HTMLDivElement>(64);
  const [dockRef, dockHeight] = useHeight<HTMLDivElement>(88);

  const cart = useCart(token, menu);
  const orders = useOrders(token);
  // SRS 8.1, C-13, C-14: this phone's part in the visit, its printed bill and
  // what the page shows once the visit ends.
  const visit = useDinerVisit({ token, feed: orders.data, initialScreen, onClearCart: cart.clear });
  const ordering = visit.screen === "order";
  const [digitalOpen, setDigitalOpen] = useState(false);
  const { restaurant, settings, table } = menu;
  // Switches as of the last orders poll (every 5 s), so a switch turned off in
  // the admin panel disappears here without a reload.
  const live = orders.data?.settings ?? settings;
  const service = useService(token, {
    chat: live.chat_enabled,
    waiter: live.call_waiter_enabled,
    bill: live.request_bill_enabled,
  });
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

  // Fresh menu when the diner comes back to the page (items may have sold out).
  useEffect(() => {
    const onVisible = () => {
      setPageVisible(document.visibilityState === "visible");
      if (document.visibilityState === "visible") void reloadMenu();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [reloadMenu]);

  const showView = useCallback(
    (next: View) => {
      if (next === view) {
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      if (view === "menu") menuScroll.current = window.scrollY;
      setView(next);
      requestAnimationFrame(() => window.scrollTo({ top: next === "menu" ? menuScroll.current : 0 }));
    },
    [view],
  );

  const dismissNotice = useCallback(() => setNotice(null), []);
  const announce = useCallback((title: string, detail?: string) => setNotice({ id: Date.now(), title, detail }), []);

  // Chat (C-10): a panel over the page. The phone's Back button closes it.
  const chatEnabled = live.chat_enabled && ordering;
  const chatVisible = chatOpen && chatEnabled;
  const openChat = useCallback(() => {
    window.history.pushState({ ...window.history.state, dinerChat: true }, "");
    setChatOpen(true);
  }, []);
  const closeChat = useCallback(() => {
    if (window.history.state?.dinerChat) window.history.back();
    else setChatOpen(false);
  }, []);
  useEffect(() => {
    const onPop = () => setChatOpen(window.history.state?.dinerChat === true);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Chat on screen: the restaurant's replies count as read.
  const chatOnScreen = chatVisible && pageVisible;
  const { unread, markRead } = service;
  useEffect(() => {
    if (chatOnScreen && unread > 0) void markRead();
  }, [chatOnScreen, unread, markRead]);

  // C-13: a newly printed bill opens by itself, but never on top of the
  // cart, the chat or the bill request (it waits until they are closed, so
  // nothing typed is interrupted). It counts as shown once closed. After the
  // table closed with a printed bill it is on screen until the diner closes
  // it; the thank-you is then all that is left.
  const { onBillClosed } = visit;
  const billAutoOpen = visit.billToOpen !== null && !cartOpen && !chatVisible && !billOpen;
  const digitalVisible = visit.screen === "bill" || (ordering && (digitalOpen || billAutoOpen));
  const openDigitalBill = useCallback(() => setDigitalOpen(true), []);
  const setDigitalBillOpen = useCallback(
    (next: boolean) => {
      setDigitalOpen(next);
      if (!next) onBillClosed();
    },
    [onBillClosed],
  );

  // C-11. Call waiter: one tap. Request bill: confirm the total first.
  const { request, requests } = service;
  const ask = useCallback(
    async (type: RequestType): Promise<string | null> => {
      const result = await request(type);
      if (!result) return null; // a request is already being sent
      if ("error" in result) return result.error;
      if (result.created) {
        announce(REQUEST_TEXT[type].notice, type === "bill" ? live.payment_note || undefined : "Please stay at your table.");
      } else {
        toast.info(REQUEST_TEXT[type].again);
      }
      return null;
    },
    [request, announce, live.payment_note],
  );

  const onAction = useCallback(
    (type: RequestType) => {
      if (requests[type]) {
        toast.info(REQUEST_TEXT[type].again);
        return;
      }
      if (type === "bill") {
        setBillError(null);
        setBillOpen(true);
        void refreshOrders(); // the latest total
        return;
      }
      void ask("waiter").then((error) => error && toast.error(error));
    },
    [requests, ask, refreshOrders],
  );

  const billTotal = orders.data ? orders.data.bill_total : null;
  const confirmBill = useCallback(async () => {
    if (billTotal === null || billTotal === 0) return; // nothing to pay: no request
    setBillError(null);
    const error = await ask("bill");
    if (error) setBillError(error);
    else setBillOpen(false);
  }, [ask, billTotal]);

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
      visit.onOrderPlaced(body.order.id);
      cart.clear();
      orders.addOrder(body.order);
      void orders.refresh();
      setCartOpen(false);
      setView("orders");
      window.scrollTo({ top: 0 });
      announce("Order placed", "The restaurant will confirm it shortly.");
    } catch {
      setPlaceError(NETWORK_ERROR);
    } finally {
      placingRef.current = false;
      setPlacing(false);
    }
  }, [cart, orders, visit, reloadMenu, settings.order_notes_enabled, token, announce]);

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
  // C-11: each action only when its switch is on.
  const actions = (["waiter", "bill"] as const).filter((type) =>
    type === "waiter" ? live.call_waiter_enabled : live.request_bill_enabled,
  );
  const showCart = view === "menu" && cart.count > 0;
  const chatGap = 12;
  const chatSpace = chatEnabled ? 60 + chatGap * 2 : 16;

  return (
    <BrandProvider brand={brand}>
      <div
        style={brand.vars as CSSProperties}
        className={cn("diner", brand.fontClassName, "mx-auto flex w-full flex-1 flex-col", ordering && "max-w-md")}
      >
        {ordering ? (
          <>
            <header className="flex items-center gap-3.5 px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-4">
              <RestaurantLogo logo={brand.logo} className="size-14" />
              <div className="min-w-0 flex-1">
                <p className="font-display text-[1.625rem] leading-[1.1] font-semibold tracking-tight text-balance">
                  {restaurant.name}
                </p>
                <p className="mt-1 text-[0.9375rem] font-medium text-(--brand-ink)">Table {table.label}</p>
              </div>
              {visit.bill && (
                <button
                  type="button"
                  onClick={openDigitalBill}
                  className={cn(
                    "flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-(--brand-soft) px-4 text-[0.9375rem] font-semibold text-(--brand-ink) transition active:scale-95",
                    FOCUS_RING,
                  )}
                >
                  <ReceiptText className="size-[1.125rem]" aria-hidden />
                  Bill
                  <span className="sr-only"> B-{visit.bill.ref_no}</span>
                </button>
              )}
            </header>

            <div
              ref={switchRef}
              className="sticky top-0 z-20 bg-(--diner-page)/92 px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 backdrop-blur-md"
            >
              <nav aria-label="Sections" className="grid h-12 grid-cols-2 rounded-full bg-(--diner-sunken) p-1">
                <SwitchButton active={view === "menu"} onClick={() => showView("menu")}>
                  Menu
                </SwitchButton>
                <SwitchButton active={view === "orders"} onClick={() => showView("orders")}>
                  Your orders
                  {activeOrders > 0 && (
                    <span className="grid h-5 min-w-5 place-items-center rounded-full bg-(--brand) px-1.5 text-xs font-bold text-(--brand-fg) tabular-nums">
                      {activeOrders}
                      <span className="sr-only"> in progress</span>
                    </span>
                  )}
                </SwitchButton>
              </nav>
            </div>

            <main className="flex-1" style={{ paddingBottom: dockHeight + chatSpace }}>
              <div hidden={view !== "menu"}>
                <MenuView
                  categories={menu.categories}
                  currency={currency}
                  cart={cart}
                  visible={view === "menu"}
                  stickyTop={switchHeight}
                />
              </div>
              <div hidden={view !== "orders"}>
                {visit.bill && <BillReady refNo={visit.bill.ref_no} onOpen={openDigitalBill} />}
                <OrdersView
                  data={visit.checking ? null : orders.data}
                  failed={orders.failed}
                  now={orders.now}
                  currency={currency}
                  tableLabel={table.label}
                  onRetry={() => void orders.refresh()}
                  onOrderMore={() => showView("menu")}
                  onCancel={cancelOrder}
                />
              </div>
            </main>

            {chatEnabled && !chatVisible && (
              <ChatButton unread={service.unread} bottom={dockHeight + chatGap} onOpen={openChat} />
            )}

            <ServiceDock
              ref={dockRef}
              cart={
                showCart
                  ? {
                      count: cart.count,
                      total: cart.total,
                      currency,
                      onOpen: () => {
                        setPlaceError(null);
                        setCartOpen(true);
                      },
                    }
                  : null
              }
              actions={actions}
              open={{ waiter: requests.waiter !== null, bill: requests.bill !== null }}
              busy={service.requesting}
              onAction={onAction}
            />

            {notice && <Notice key={notice.id} title={notice.title} detail={notice.detail} onDone={dismissNotice} />}

            {chatVisible && (
              <ChatPanel
                messages={service.messages}
                failed={service.failed}
                restaurantName={restaurant.name}
                tableLabel={table.label}
                keyboard={keyboard}
                draft={chatDraft}
                setDraft={setChatDraft}
                onSend={service.send}
                onClose={closeChat}
              />
            )}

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
            />

            {live.request_bill_enabled && (
              <BillSheet
                open={billOpen}
                onOpenChange={setBillOpen}
                total={billTotal}
                currency={currency}
                tableLabel={table.label}
                paymentNote={live.payment_note}
                sending={service.requesting === "bill"}
                error={billError}
                onConfirm={() => void confirmBill()}
              />
            )}
          </>
        ) : (
          <ThankYou name={restaurant.name} logo={brand.logo} />
        )}

        {/* Same place in both screens, so a bill on screen stays put when the table closes. */}
        <DigitalBillSheet open={digitalVisible} onOpenChange={setDigitalBillOpen} bill={visit.bill} />
      </div>
    </BrandProvider>
  );
}

// C-13: the printed bill, one tap away at the top of "Your orders" while the
// table is open.
function BillReady({ refNo, onOpen }: { refNo: number; onOpen: () => void }) {
  return (
    <div className="px-4 pt-5">
      <div className="flex items-center gap-3.5 rounded-3xl bg-(--brand-soft) py-3.5 pr-3.5 pl-4">
        <ReceiptText className="size-6 shrink-0 text-(--brand-ink)" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-[1rem] leading-tight font-semibold">Your bill B-{refNo}</p>
          <p className="mt-0.5 text-[0.875rem] text-(--diner-muted)">
            Printed by the restaurant.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpen}
          className={cn(
            "h-11 shrink-0 rounded-2xl bg-(--brand) px-4 text-[0.9375rem] font-semibold text-(--brand-fg) transition active:scale-95",
            FOCUS_RING,
          )}
        >
          View bill
        </button>
      </div>
    </div>
  );
}

function SwitchButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-10 items-center justify-center gap-2 rounded-full text-[0.9375rem] font-semibold transition-[background-color,color,box-shadow] duration-200",
        FOCUS_RING,
        active
          ? "bg-(--diner-card) text-(--diner-ink) shadow-[0_2px_8px_-3px_rgb(0_0_0/0.25)]"
          : "text-(--diner-muted)",
      )}
    >
      {children}
    </button>
  );
}
