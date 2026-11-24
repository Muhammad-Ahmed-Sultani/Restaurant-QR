"use client";

import { Check, Clock3, RefreshCw, UtensilsCrossed } from "lucide-react";
import { useState, type CSSProperties } from "react";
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
import { orderDisplay, type DisplayState } from "@/lib/order-status";
import type { CustomerOrder, OrdersResponse } from "@/lib/customer/types";
import { BRAND_SCOPE } from "./brand";

// C-07 live order tickets, C-08 order more, C-09 cancel, C-12 running bill.
export function OrdersView({
  data,
  failed,
  now,
  currency,
  tableLabel,
  brand,
  onRetry,
  onOrderMore,
  onCancel,
}: {
  data: OrdersResponse | null;
  failed: boolean;
  now: number | null;
  currency: string;
  tableLabel: string;
  brand: CSSProperties;
  onRetry: () => void;
  onOrderMore: () => void;
  onCancel: (orderId: string) => Promise<void>;
}) {
  const [confirming, setConfirming] = useState<string | null>(null);

  if (!data) {
    if (failed) {
      return (
        <div className="flex flex-col items-center px-8 py-20 text-center">
          <p className="font-display text-xl font-semibold">Can&apos;t load your orders</p>
          <p className="mt-2 text-(--diner-muted)">Check your connection, then try again.</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-6 flex h-12 items-center gap-2 rounded-full bg-(--brand) px-6 font-semibold text-(--brand-fg)"
          >
            <RefreshCw className="size-4" aria-hidden />
            Try again
          </button>
        </div>
      );
    }
    return (
      <div className="space-y-4 px-4 pt-6" aria-busy="true" aria-label="Loading your orders">
        {[0, 1].map((i) => (
          <div key={i} className="h-44 animate-pulse rounded-2xl bg-black/[0.06]" />
        ))}
      </div>
    );
  }

  if (data.orders.length === 0) {
    return (
      <div className="flex flex-col items-center px-8 pt-20 pb-10 text-center">
        <div className="grid size-16 place-items-center rounded-2xl bg-(--brand-soft) text-(--brand)">
          <UtensilsCrossed className="size-7" aria-hidden />
        </div>
        <p className="font-display mt-5 text-2xl font-semibold tracking-tight">No orders yet</p>
        <p className="mt-2 max-w-[18rem] text-(--diner-muted)">
          Orders placed from table {tableLabel} appear here, with live updates from the kitchen.
        </p>
        <button
          type="button"
          onClick={onOrderMore}
          className="mt-7 h-12 rounded-full bg-(--brand) px-7 font-semibold text-(--brand-fg) shadow-md shadow-black/10"
        >
          Browse the menu
        </button>
      </div>
    );
  }

  const canCancel = data.settings.customer_can_cancel_order;
  const grace = data.settings.overdue_grace_minutes;
  const clock = now ?? Date.parse(data.server_now);

  return (
    <div className="px-4 pt-6">
      <h1 className="font-display text-[1.75rem] leading-tight font-semibold tracking-tight">Your orders</h1>
      <p className="mt-1 text-sm text-(--diner-muted)">Everyone at table {tableLabel} sees the same list.</p>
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
              grace={grace}
              now={clock}
              onCancel={canCancel && order.status === "pending" ? () => setConfirming(order.id) : undefined}
            />
          </li>
        ))}
      </ol>

      <section aria-label="Table bill" className="mt-6 rounded-2xl bg-(--diner-ink) px-5 py-5 text-white">
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-white/70">Table total</span>
          <span className="font-display text-[1.75rem] font-semibold tabular-nums">
            {formatPrice(currency, data.bill_total)}
          </span>
        </div>
        {data.settings.payment_note && <p className="mt-1 text-sm text-white/70">{data.settings.payment_note}</p>}
        <button
          type="button"
          onClick={onOrderMore}
          className="mt-5 h-12 w-full rounded-xl bg-(--brand) font-semibold text-(--brand-fg) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          Order more
        </button>
      </section>

      <AlertDialog open={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
        <AlertDialogContent style={brand} className={`${BRAND_SCOPE} text-(--diner-ink)`}>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-xl">Cancel this order?</AlertDialogTitle>
            <AlertDialogDescription>
              The restaurant hasn&apos;t confirmed it yet, so it can still be cancelled. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <button
              type="button"
              onClick={() => setConfirming(null)}
              className="h-11 rounded-xl border border-(--diner-rule) px-4 font-medium"
            >
              Keep order
            </button>
            <button
              type="button"
              onClick={() => {
                const id = confirming;
                setConfirming(null);
                if (id) void onCancel(id);
              }}
              className="h-11 rounded-xl bg-red-600 px-4 font-semibold text-white"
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
  grace,
  now,
  onCancel,
}: {
  order: CustomerOrder;
  currency: string;
  grace: number;
  now: number;
  onCancel?: () => void;
}) {
  const status = orderDisplay(order, grace, now);
  const closed = status.state === "cancelled" || status.state === "rejected";
  const placed = new Date(order.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  return (
    <article
      aria-label={`Order placed at ${placed}`}
      className={cn("overflow-hidden rounded-b-2xl drop-shadow-[0_1px_1px_rgba(0,0,0,0.06)]", closed && "opacity-75")}
    >
      <div className="ticket-edge" aria-hidden />
      <div className="bg-(--diner-card) px-4 pt-2 pb-4">
        <p className="text-xs text-(--diner-muted)">Placed at {placed}</p>

        <div aria-live="polite">
          <p
            key={status.state}
            className={cn(
              "font-display animate-in fade-in slide-in-from-bottom-1 mt-1 text-[1.1875rem] leading-snug font-semibold duration-300",
              TONE[status.state],
            )}
          >
            {status.state === "served" && <Check className="mr-1 inline size-5 -translate-y-px" aria-hidden />}
            {status.text}
          </p>
          {status.countdown && (
            <p className="mt-1 flex items-center gap-1.5 text-[0.9375rem] font-medium text-(--brand)">
              <Clock3 className="size-4" aria-hidden />
              {status.countdown}
            </p>
          )}
        </div>

        <Progress state={status.state} value={status.progress} />

        <ul className="mt-4 space-y-1.5 border-t border-dashed border-(--diner-rule) pt-3.5">
          {order.items.map((item) => (
            <li key={item.id} className="flex gap-3 text-[0.9375rem]">
              <span className="w-7 shrink-0 text-(--diner-muted) tabular-nums">{item.quantity}×</span>
              <span className="min-w-0 flex-1">{item.name}</span>
              <span className="text-(--diner-muted) tabular-nums">{formatPrice(currency, item.price * item.quantity)}</span>
            </li>
          ))}
        </ul>

        {order.note && (
          <p className="mt-3 rounded-lg bg-(--diner-page) px-3 py-2 text-sm text-(--diner-muted)">
            <span className="font-medium text-(--diner-ink)">Request: </span>
            {order.note}
          </p>
        )}

        <div className="mt-3 flex items-center justify-between gap-3 border-t border-(--diner-rule) pt-3">
          {onCancel ? (
            <button
              type="button"
              onClick={onCancel}
              className="-ml-2 h-11 rounded-lg px-2 text-sm font-medium text-red-700 active:bg-red-50"
            >
              Cancel order
            </button>
          ) : (
            <span />
          )}
          <span className={cn("font-display text-lg font-semibold tabular-nums", closed && "line-through decoration-1")}>
            {formatPrice(currency, order.total)}
          </span>
        </div>
      </div>
    </article>
  );
}

// Wait-time track. Pending pulses quietly; accepted fills with the wait time.
function Progress({ state, value }: { state: DisplayState; value: number | null }) {
  if (state === "pending") {
    return (
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-(--brand-soft)" aria-hidden>
        <div className="h-full w-1/3 animate-pulse rounded-full bg-(--brand-line)" />
      </div>
    );
  }
  if (value === null) return null;
  const fill = state === "delayed" ? "bg-amber-500" : "bg-(--brand)";
  return (
    <div
      className="mt-3 h-1.5 overflow-hidden rounded-full bg-(--brand-soft)"
      role="progressbar"
      aria-label="Preparation progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
    >
      <div
        className={cn("h-full rounded-full transition-[width] duration-1000 ease-linear motion-reduce:transition-none", fill)}
        style={{ width: `${Math.max(4, value * 100)}%` }}
      />
    </div>
  );
}
