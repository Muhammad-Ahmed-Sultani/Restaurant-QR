"use client";

import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { VisitSummary } from "@/lib/counter-board";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ClockTime } from "./bits";

// K-06: one card per open visit. Close table goes through close_visit(); the
// parent shows the confirmation when orders are not served yet (SRS 8).
export function TableCard({
  visit,
  symbol,
  busy,
  unread,
  onClose,
  onOpenChat,
}: {
  visit: VisitSummary;
  symbol: string;
  busy: boolean;
  /** Unread customer messages (K-08); tapping the badge opens the thread. */
  unread: number;
  onClose: () => void;
  onOpenChat: () => void;
}) {
  const pending = visit.unserved.filter((o) => o.status === "pending").length;
  const cooking = visit.unserved.length - pending;
  const count = visit.orders.length;

  return (
    <article
      className="rounded-xl bg-(--ticket) p-4 shadow-[0_1px_0_var(--rail-deep),0_6px_18px_-10px_rgb(26_34_48/0.35)]"
      aria-label={`Table ${visit.table_label}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-counter-tight text-4xl font-bold leading-none">{visit.table_label}</h3>
          <p className="mt-1.5 text-base text-(--ink-soft)">
            {count === 0 ? "No orders" : `${count} order${count === 1 ? "" : "s"}`}
            {pending > 0 && <span className="ml-2 font-semibold text-primary">{pending} new</span>}
            {cooking > 0 && <span className="ml-2 font-semibold text-(--ink)">{cooking} in progress</span>}
          </p>
        </div>
        <div className="text-right">
          <p className="font-counter-tight text-3xl font-bold leading-none">{formatPrice(symbol, visit.total)}</p>
          <p className="mt-1.5 text-sm text-(--ink-soft)">Running total</p>
        </div>
      </div>

      {unread > 0 && (
        <button
          type="button"
          onClick={onOpenChat}
          className="mt-3 flex h-12 w-full items-center gap-2.5 rounded-lg bg-primary px-3 text-left text-base font-semibold text-primary-foreground outline-none focus-visible:ring-3 focus-visible:ring-(--ink)"
        >
          <MessageCircle className="size-5" aria-hidden />
          {unread} new message{unread === 1 ? "" : "s"}
          <span className="ml-auto text-sm font-medium opacity-85">Open chat</span>
        </button>
      )}

      {visit.served.length > 0 && (
        <ul className="mt-3 divide-y divide-(--rule) border-y border-(--rule)">
          {visit.served.map((order) => (
            <li key={order.id} className="flex items-baseline gap-3 py-2 text-base">
              <span className="shrink-0 text-(--ink-soft)">
                {order.served_at ? <ClockTime iso={order.served_at} /> : "Served"}
              </span>
              <span className="min-w-0 flex-1 truncate">
                {order.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}
              </span>
              <span className="font-counter-tight shrink-0 text-lg font-semibold">{formatPrice(symbol, order.total)}</span>
            </li>
          ))}
        </ul>
      )}

      <Button
        variant="outline"
        className={cn(
          "mt-4 h-14 w-full border-2 border-(--ink) text-lg font-semibold hover:bg-(--ink) hover:text-white",
        )}
        disabled={busy}
        onClick={onClose}
      >
        Close table
      </Button>
    </article>
  );
}
