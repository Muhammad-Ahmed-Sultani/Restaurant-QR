"use client";

import { ReceiptText, UtensilsCrossed } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "cn";
import { formatPrice } from "@/lib/format";
import type { ApiError, MenuResponse, PlaceOrderResponse } from "@/lib/customer/types";
import { RestaurantMark } from "./bits";
import { BRAND_SCOPE, brandStyle } from "./brand";
import { CartSheet } from "./cart-sheet";
import { MenuView } from "./menu-view";
import { OrdersView } from "./orders-view";
import { useCart } from "./use-cart";
import { useOrders } from "./use-orders";

type Tab = "menu" | "orders";

const NETWORK_ERROR = "Can't reach the restaurant. Check your connection and try again.";

export function CustomerApp({ token, initialMenu }: { token: string; initialMenu: MenuResponse }) {
  const [menu, setMenu] = useState(initialMenu);
  const [tab, setTab] = useState<Tab>("menu");
  const [cartOpen, setCartOpen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const placingRef = useRef(false);
  const menuScroll = useRef(0);

  const cart = useCart(token, menu);
  const orders = useOrders(token);
  const { restaurant, settings, table } = menu;
  const brand = useMemo(() => brandStyle(restaurant.primary_color), [restaurant.primary_color]);
  const currency = restaurant.currency_symbol;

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
      if (document.visibilityState === "visible") void reloadMenu();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [reloadMenu]);

  const switchTab = useCallback(
    (next: Tab) => {
      if (next === tab) {
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      if (tab === "menu") menuScroll.current = window.scrollY;
      setTab(next);
      requestAnimationFrame(() => window.scrollTo({ top: next === "menu" ? menuScroll.current : 0 }));
    },
    [tab],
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
  const showCartBar = tab === "menu" && cart.count > 0;

  return (
    <div style={brand} className={`${BRAND_SCOPE} mx-auto flex w-full max-w-md flex-1 flex-col`}>
      <header className="flex items-center gap-3 px-4 pt-6 pb-3">
        <RestaurantMark logo={restaurant.logo_url} name={restaurant.name} />
        <div className="min-w-0">
          <p className="font-display truncate text-[1.375rem] leading-tight font-bold tracking-tight">{restaurant.name}</p>
          <p className="mt-0.5 text-sm font-medium text-(--brand)">Table {table.label}</p>
        </div>
      </header>

      <main
        className={cn(
          "flex-1",
          showCartBar ? "pb-[calc(9.5rem+env(safe-area-inset-bottom))]" : "pb-[calc(5.5rem+env(safe-area-inset-bottom))]",
        )}
      >
        <div hidden={tab !== "menu"}>
          <MenuView categories={menu.categories} currency={currency} cart={cart} visible={tab === "menu"} />
        </div>
        <div hidden={tab !== "orders"}>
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
      </main>

      <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md">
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

        <nav
          aria-label="Sections"
          className="grid grid-cols-2 border-t border-(--diner-rule) bg-(--diner-card)/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
        >
          <TabButton active={tab === "menu"} onClick={() => switchTab("menu")} icon={<UtensilsCrossed className="size-5" aria-hidden />}>
            Menu
          </TabButton>
          <TabButton active={tab === "orders"} onClick={() => switchTab("orders")} icon={<ReceiptText className="size-5" aria-hidden />}>
            Orders
            {activeOrders > 0 && (
              <span className="absolute top-1.5 left-[calc(50%+0.5rem)] grid h-5 min-w-5 place-items-center rounded-full bg-(--brand) px-1 text-[0.6875rem] font-bold text-(--brand-fg) tabular-nums">
                {activeOrders}
                <span className="sr-only"> active</span>
              </span>
            )}
          </TabButton>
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
  icon: React.ReactNode;
  children: React.ReactNode;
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
