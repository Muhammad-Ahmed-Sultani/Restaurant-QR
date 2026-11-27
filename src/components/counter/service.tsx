"use client";

import { Banknote, Check, ConciergeBell, MessageCircle, Printer } from "lucide-react";
import type { VisitSummary } from "@/lib/counter-board";
import { formatSince } from "@/lib/counter-board";
import type { CounterRequest } from "@/lib/counter/types";
import { formatPrice } from "@/lib/format";
import type { RequestType } from "@/lib/service-board";
import { cn } from "@/lib/utils";
import { CounterButton, DoneOverlay, TableTile } from "./bits";

const MINUTE = 60_000;
const LONG_WAIT_MIN = 3;

const TYPE: Record<RequestType, { label: string; icon: React.ReactNode }> = {
  waiter: { label: "Waiter", icon: <ConciergeBell className="size-5" aria-hidden /> },
  bill: { label: "Bill", icon: <Banknote className="size-5" aria-hidden /> },
};

// K-07: one open waiter or bill request. Seen is the only button.
export function RequestRow({
  request,
  now,
  total,
  symbol,
  pending,
  alarm,
  done,
  onSeen,
  printing = false,
  onPrint,
}: {
  request: CounterRequest;
  now: number;
  /** Running total of the table (bill requests). */
  total: number | undefined;
  symbol: string;
  pending: string | null;
  alarm: boolean;
  done: string | null;
  onSeen: () => void;
  /** K-11: bill requests print the table's bill in one tap (and count as seen). */
  printing?: boolean;
  onPrint?: () => void;
}) {
  const type = TYPE[request.type];
  const waited = Math.floor((now - Date.parse(request.created_at)) / MINUTE);
  return (
    <article
      data-alarm={alarm && !done ? "service" : undefined}
      aria-label={`Table ${request.table_label}: ${type.label.toLowerCase()} request`}
      aria-busy={pending ? true : undefined}
      inert={done ? true : undefined}
      className="relative flex overflow-hidden rounded-2xl bg-(--surface) shadow-[0_1px_2px_rgb(23_32_44/0.06)]"
    >
      <TableTile label={request.table_label} tone="service" compact />
      <div className="flex min-w-0 flex-1 items-center gap-2.5 py-1.5 pr-2 pl-3">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-lg leading-tight font-bold">
            {type.icon}
            {type.label}
            {total !== undefined && total > 0 && (
              <span className="font-counter-tight ml-1 truncate text-lg font-semibold text-(--ink-soft)">{formatPrice(symbol, total)}</span>
            )}
          </p>
          <p className={cn("mt-0.5 text-[14px] whitespace-nowrap", waited >= LONG_WAIT_MIN ? "font-semibold text-(--late)" : "text-(--ink-soft)")}>
            {waited < 1 ? "Just now" : `Waiting ${formatSince(request.created_at, now)}`}
          </p>
        </div>
        {onPrint && (
          <CounterButton
            variant="primary"
            pending={printing}
            pendingLabel="Printing"
            onClick={onPrint}
            aria-label={`Print bill: table ${request.table_label}`}
            className="h-11 px-3"
          >
            <Printer aria-hidden />
            Print
          </CounterButton>
        )}
        <CounterButton
          variant={onPrint ? "outline" : "primary"}
          pending={pending !== null}
          pendingLabel={pending ?? undefined}
          onClick={onSeen}
          aria-label={`Seen: table ${request.table_label} ${type.label.toLowerCase()}`}
          className="h-11 px-3.5"
        >
          <Check aria-hidden />
          Seen
        </CounterButton>
      </div>
      {done && <DoneOverlay text={done} />}
    </article>
  );
}

// K-06: one open table. A table can be open with no orders (a waiter call or
// a message opened it): it then says why it is open instead of "Rs 0".
export function TableRow({
  visit,
  symbol,
  requests,
  unread,
  pending,
  done,
  printing,
  onPrint,
  onClose,
  onOpenChat,
}: {
  visit: VisitSummary;
  symbol: string;
  /** Open request types of this table. */
  requests: RequestType[];
  /** Unread customer messages (K-08). */
  unread: number;
  pending: string | null;
  done: string | null;
  /** K-11: Print bill (only when there is something on the bill). */
  printing: boolean;
  onPrint: () => void;
  onClose: () => void;
  onOpenChat: () => void;
}) {
  const fresh = visit.unserved.filter((o) => o.status === "pending").length;
  const cooking = visit.unserved.length - fresh;
  const served = visit.served.length;
  const hasOrders = visit.orders.length > 0;
  const status = hasOrders
    ? [served && `${served} served`, cooking && `${cooking} cooking`, fresh && `${fresh} new`].filter(Boolean).join(", ")
    : "No orders yet";
  const billAsked = requests.includes("bill");

  return (
    <article
      aria-label={`Table ${visit.table_label}`}
      aria-busy={pending ? true : undefined}
      inert={done ? true : undefined}
      className="relative rounded-2xl bg-(--surface) px-3.5 py-3 shadow-[0_1px_2px_rgb(23_32_44/0.06)]"
    >
      <div className="flex items-center gap-3">
        <h3 className="font-counter-tight w-14 shrink-0 text-[2rem] leading-none font-bold">{visit.table_label}</h3>
        <div className="min-w-0 flex-1">
          <p className="font-counter-tight text-xl leading-tight font-bold">
            {hasOrders ? formatPrice(symbol, visit.total) : <span className="text-(--ink-faint)">No bill yet</span>}
          </p>
          <p className="truncate text-[14px] text-(--ink-soft)">{status}</p>
        </div>
        {hasOrders && (
          <CounterButton
            variant={billAsked ? "primary" : "outline"}
            className="h-11 px-3 text-base"
            pending={printing}
            pendingLabel="Printing"
            onClick={onPrint}
          >
            <Printer aria-hidden />
            Print bill<span className="sr-only"> for table {visit.table_label}</span>
          </CounterButton>
        )}
        <CounterButton
          variant={billAsked && !hasOrders ? "primary" : "outline"}
          className="h-11 px-3.5 text-base"
          pending={pending !== null}
          pendingLabel={pending ?? undefined}
          onClick={onClose}
        >
          Close<span className="sr-only"> table {visit.table_label}</span>
        </CounterButton>
      </div>
      {(requests.length > 0 || unread > 0) && (
        <div className="mt-2 flex flex-wrap gap-1.5 pl-[68px]">
          {requests.map((type) => (
            <span
              key={type}
              className="inline-flex items-center gap-1 rounded-full bg-(--service-tint) px-2.5 py-1 text-[13px] font-semibold text-(--service-ink) [&_svg]:size-4"
            >
              {TYPE[type].icon}
              {type === "bill" ? "Bill requested" : "Waiter called"}
            </span>
          ))}
          {unread > 0 && (
            <button
              type="button"
              onClick={onOpenChat}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-(--ink) px-2.5 py-1 text-[13px] font-semibold text-white outline-none hover:bg-(--ink)/85 focus-visible:ring-3 focus-visible:ring-(--new)/45"
            >
              <MessageCircle className="size-4" aria-hidden />
              {unread} new message{unread === 1 ? "" : "s"}
            </button>
          )}
        </div>
      )}
      {done && <DoneOverlay text={done} />}
    </article>
  );
}
