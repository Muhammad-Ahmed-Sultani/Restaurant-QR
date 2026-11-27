"use client";

import { Check, Clock3, RefreshCw, UtensilsCrossed, Wallet } from "lucide-react";
import { useState } from "react";
import { cn } from "cn";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { formatPrice } from "@/lib/format";
import { orderDisplay, type DisplayState, type OrderDisplay } from "@/lib/order-status";
import type { CustomerOrder, OrdersResponse } from "@/lib/customer/types";
import { Blank, FOCUS_RING, PrimaryButton, SecondaryButton, useBrandScope } from "./bits";

// C-07 live order tickets, C-08 order more, C-09 cancel, C-12 running bill.
export function OrdersView({
  data,
  failed,
  now,
  currency,
  tableLabel,
  onRetry,
  onOrderMore,
  onCancel,
}: {
  data: OrdersResponse | null;
  failed: boolean;
  now: number | null;
  currency: string;
  tableLabel: string;
  onRetry: () => void;
  onOrderMore: () => void;
  onCancel: (orderId: string) => Promise<void>;
}) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const dialogScope = useBrandScope("text-(--diner-ink)");

  if (!data) {
    if (failed) {
      return (
        <Blank
          icon={<RefreshCw aria-hidden />}
          title="Can't load your orders"
          className="pt-16 pb-10"
          action={
            <PrimaryButton onClick={onRetry} className="h-12 text-base">
              <RefreshCw className="size-4" aria-hidden />
              Try again
            </PrimaryButton>
          }
        >
          Check your connection, then try again.
        </Blank>
      );
    }
    return (
      <div className="space-y-4 px-4 pt-6" aria-busy="true" aria-label="Loading your orders">
        <div className="h-8 w-44 animate-pulse rounded-lg bg-black/[0.06]" />
        {[0, 1].map((i) => (
          <div key={i} className="h-52 animate-pulse rounded-3xl bg-black/[0.05]" />
        ))}
      </div>
    );
  }

  if (data.orders.length === 0) {
    return (
      <Blank
        icon={<UtensilsCrossed aria-hidden />}
        title="No orders yet"
        className="pt-16 pb-10"
        action={
          <PrimaryButton onClick={onOrderMore} className="h-12 text-base">
            Browse the menu
          </PrimaryButton>
        }
      >
        Orders from table {tableLabel} appear here, with live updates from the kitchen.
      </Blank>
    );
  }

  const canCancel = data.settings.customer_can_cancel_order;
  const grace = data.settings.overdue_grace_minutes;
  const clock = now ?? Date.parse(data.server_now);

  return (
    <div className="px-4 pt-6">
      <h1 className="font-display text-[1.875rem] leading-tight font-semibold tracking-tight">Your orders</h1>
      <p className="mt-1 text-[0.9375rem] text-(--diner-muted)">Everyone at table {tableLabel} sees the same list.</p>
      {failed && (
        <p role="status" className="mt-3 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
          Connection lost. Showing the last update; retrying…
        </p>
      )}

      <ol className="mt-5 space-y-4">
        {data.orders.map((order) => (
          <li key={order.id}>
            <OrderTicket
              order={order}
              currency={currency}
              status={orderDisplay(order, grace, clock)}
              onCancel={canCancel && order.status === "pending" ? () => setConfirming(order.id) : undefined}
            />
          </li>
        ))}
      </ol>

      <section aria-label="Table bill" className="mt-6 rounded-3xl bg-(--brand-soft) px-5 pt-5 pb-5">
        <div className="flex items-end justify-between gap-4">
          <span className="pb-1 text-[0.9375rem] font-medium text-(--brand-ink)">Table total</span>
          <span className="font-display text-[2rem] leading-none font-semibold tracking-tight tabular-nums">
            {formatPrice(currency, data.bill_total)}
          </span>
        </div>
        {data.settings.payment_note && (
          <p className="mt-3 flex items-center gap-2 text-[0.9375rem]">
            <Wallet className="size-[1.125rem] shrink-0 text-(--brand-ink)" aria-hidden />
            {data.settings.payment_note}
          </p>
        )}
        <PrimaryButton onClick={onOrderMore} className="mt-5 w-full">
          Order more
        </PrimaryButton>
      </section>

      <AlertDialog open={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
        <AlertDialogContent style={dialogScope.style} className={cn(dialogScope.className, "rounded-3xl")}>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-xl">Cancel this order?</AlertDialogTitle>
            <AlertDialogDescription className="text-[0.9375rem]">
              The restaurant hasn&apos;t confirmed it yet, so it can still be cancelled. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <SecondaryButton onClick={() => setConfirming(null)}>Keep order</SecondaryButton>
            <button
              type="button"
              onClick={() => {
                const id = confirming;
                setConfirming(null);
                if (id) void onCancel(id);
              }}
              className={cn("h-12 rounded-2xl bg-red-600 px-5 font-semibold text-white", FOCUS_RING)}
            >
              Cancel order
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

const TONE: Record<DisplayState, string> = {
  pending: "text-(--diner-ink)",
  preparing: "text-(--diner-ink)",
  almost_ready: "text-(--diner-ink)",
  any_moment: "text-(--diner-ink)",
  delayed: "text-amber-800",
  served: "text-emerald-800",
  rejected: "text-red-800",
  cancelled: "text-(--diner-muted)",
};

function OrderTicket({
  order,
  currency,
  status,
  onCancel,
}: {
  order: CustomerOrder;
  currency: string;
  status: OrderDisplay;
  onCancel?: () => void;
}) {
  const closed = status.state === "cancelled" || status.state === "rejected";
  const placed = new Date(order.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  return (
    <article
      aria-label={`Order placed at ${placed}`}
      className={cn(
        "rounded-3xl bg-(--diner-card) px-5 pt-4 pb-5 shadow-[0_2px_10px_-6px_rgb(0_0_0/0.18)] ring-1 ring-black/[0.05]",
        closed && "opacity-80",
      )}
    >
      <p className="text-sm text-(--diner-muted)">Placed at {placed}</p>

      <div aria-live="polite" className="mt-1.5">
        <p
          key={status.state}
          className={cn(
            "font-display animate-in fade-in slide-in-from-bottom-1 flex items-start gap-2 text-[1.25rem] leading-snug font-semibold duration-300",
            TONE[status.state],
          )}
        >
          {status.state === "served" && (
            <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-emerald-700 text-white">
              <Check className="size-4" strokeWidth={3} aria-hidden />
            </span>
          )}
          <span>{status.text}</span>
        </p>
        {status.countdown && <Countdown text={status.countdown} />}
      </div>

      <Progress state={status.state} value={status.progress} />

      <ul className="mt-4 space-y-2 border-t border-(--diner-rule) pt-4">
        {order.items.map((item) => (
          <li key={item.id} className="flex gap-3 text-base">
            <span className="w-8 shrink-0 font-medium text-(--diner-muted) tabular-nums">{item.quantity}×</span>
            <span className="min-w-0 flex-1">{item.name}</span>
            <span className="text-(--diner-muted) tabular-nums">{formatPrice(currency, item.price * item.quantity)}</span>
          </li>
        ))}
      </ul>

      {order.note && (
        <p className="mt-3 rounded-xl bg-(--diner-page) px-3.5 py-2.5 text-[0.9375rem] text-(--diner-muted)">
          <span className="font-semibold text-(--diner-ink)">Special request: </span>
          {order.note}
        </p>
      )}

      <div className="mt-4 flex items-baseline justify-between gap-3 border-t border-(--diner-rule) pt-3.5">
        <span className="text-[0.9375rem] text-(--diner-muted)">Order total</span>
        <span className={cn("text-lg font-semibold tabular-nums", closed && "text-(--diner-muted) line-through decoration-1")}>
          {formatPrice(currency, order.total)}
        </span>
      </div>
      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          className={cn(
            "mt-4 h-11 w-full rounded-2xl text-[0.9375rem] font-semibold text-red-700 ring-1 ring-red-200 ring-inset active:bg-red-50",
            FOCUS_RING,
          )}
        >
          Cancel order
        </button>
      )}
    </article>
  );
}

// "Ready in ~12 min" (SRS 9.3 wording), with the time as the large figure.
function Countdown({ text }: { text: string }) {
  const lead = "Ready in ";
  const value = text.startsWith(lead) ? text.slice(lead.length) : text;
  return (
    <p className="mt-3 flex items-center gap-3" aria-label={text}>
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-(--brand-soft) text-(--brand-ink)">
        <Clock3 className="size-5" aria-hidden />
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-sm text-(--diner-muted)">Ready in</span>
        <span className="font-display text-[1.75rem] leading-none font-semibold tracking-tight text-(--brand-ink) tabular-nums">
          {value}
        </span>
      </span>
    </p>
  );
}

// Wait-time track. Pending pulses quietly; accepted fills with the wait time.
function Progress({ state, value }: { state: DisplayState; value: number | null }) {
  if (state === "pending") {
    return (
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-(--brand-soft)" aria-hidden>
        <div className="h-full w-1/3 animate-pulse rounded-full bg-(--brand-line)" />
      </div>
    );
  }
  if (value === null) return null;
  const fill = state === "delayed" ? "bg-amber-500" : "bg-(--brand-ink)";
  return (
    <div
      className="mt-4 h-2 overflow-hidden rounded-full bg-(--brand-soft)"
      role="progressbar"
      aria-label="Preparation progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
    >
      <div
        className={cn("h-full rounded-full transition-[width] duration-1000 ease-linear", fill)}
        style={{ width: `${Math.max(4, value * 100)}%` }}
      />
    </div>
  );
}
