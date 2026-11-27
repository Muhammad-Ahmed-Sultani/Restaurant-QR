"use client";

import { Check, ConciergeBell, ReceiptText } from "lucide-react";
import { forwardRef, type ReactNode } from "react";
import { cn } from "cn";
import { formatPrice } from "@/lib/format";
import type { RequestType } from "@/lib/service-board";
import { FOCUS_RING } from "./bits";

export const REQUEST_TEXT: Record<
  RequestType,
  { ask: string; open: string; again: string; notice: string; icon: ReactNode }
> = {
  waiter: {
    ask: "Call waiter",
    open: "Waiter coming",
    again: "A waiter is already on the way.",
    notice: "A waiter is on the way",
    icon: <ConciergeBell aria-hidden />,
  },
  bill: {
    ask: "Request bill",
    open: "Bill coming",
    again: "Your bill is already on the way.",
    notice: "Your bill is on the way",
    icon: <ReceiptText aria-hidden />,
  },
};

// The fixed bottom of the screen: the cart bar (menu, when something is in the
// cart) above the two service actions. The page keeps room for it below its
// content, so it never covers dishes, orders or totals.
export const ServiceDock = forwardRef<
  HTMLDivElement,
  {
    cart: { count: number; total: number; currency: string; onOpen: () => void } | null;
    actions: RequestType[];
    open: Record<RequestType, boolean>;
    busy: RequestType | null;
    onAction: (type: RequestType) => void;
  }
>(function ServiceDock({ cart, actions, open, busy, onAction }, ref) {
  const empty = !cart && actions.length === 0;
  return (
    <div
      ref={ref}
      className={cn(
        "fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md",
        !empty &&
          "border-t border-(--diner-rule) bg-(--diner-card)/95 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-10px_30px_-18px_rgb(0_0_0/0.3)] backdrop-blur-md",
      )}
    >
      {cart && (
        <button
          type="button"
          onClick={cart.onOpen}
          className={cn(
            "animate-in fade-in slide-in-from-bottom-2 mb-2.5 flex h-14 w-full items-center gap-3 rounded-2xl bg-(--brand) pr-5 pl-2.5 text-(--brand-fg) shadow-[0_10px_24px_-12px_rgb(0_0_0/0.5)] transition duration-200 active:scale-[0.99]",
            FOCUS_RING,
          )}
        >
          <span className="grid h-9 min-w-9 place-items-center rounded-xl bg-current/15 px-2 font-semibold tabular-nums">
            <span className="text-(--brand-fg)">{cart.count}</span>
            <span className="sr-only">{cart.count === 1 ? "item" : "items"}</span>
          </span>
          <span className="flex-1 text-left text-[1.0625rem] font-semibold">View your order</span>
          <span className="text-[1.0625rem] font-semibold tabular-nums">{formatPrice(cart.currency, cart.total)}</span>
        </button>
      )}

      {actions.length > 0 && (
        <div className={cn("grid gap-2.5", actions.length === 2 ? "grid-cols-2" : "grid-cols-1")}>
          {actions.map((type) => (
            <ServiceButton
              key={type}
              type={type}
              open={open[type]}
              busy={busy === type}
              onClick={() => onAction(type)}
            />
          ))}
        </div>
      )}
    </div>
  );
});

function ServiceButton({
  type,
  open,
  busy,
  onClick,
}: {
  type: RequestType;
  open: boolean;
  busy: boolean;
  onClick: () => void;
}) {
  const text = REQUEST_TEXT[type];
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      aria-label={open ? `${text.open}. ${text.again}` : text.ask}
      className={cn(
        "relative flex h-14 min-w-0 items-center justify-center gap-2 rounded-2xl px-2 text-[0.9375rem] font-semibold min-[380px]:gap-2.5 min-[380px]:text-base transition-[transform,background-color,color] duration-200 active:scale-[0.97] disabled:opacity-70 [&_svg]:size-[1.375rem] [&_svg]:shrink-0",
        FOCUS_RING,
        open
          ? "bg-(--brand) text-(--brand-fg)"
          : "bg-(--brand-soft) text-(--brand-ink) ring-1 ring-(--brand-line)/60 ring-inset",
        busy && "animate-pulse",
      )}
    >
      {open ? (
        <span className="diner-beacon grid size-6 shrink-0 place-items-center rounded-full bg-(--brand-fg) text-(--brand)">
          <Check className="!size-4" strokeWidth={3} aria-hidden />
        </span>
      ) : (
        text.icon
      )}
      <span className="truncate">{open ? text.open : text.ask}</span>
    </button>
  );
}
