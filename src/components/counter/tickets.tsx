"use client";

import { useState, type FormEvent } from "react";
import { AlarmClockPlus, Check, Clock3, X } from "lucide-react";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Button } from "@/components/ui/button";
import { formatClock, formatSince, isOverdue, remainingMs } from "@/lib/counter-board";
import type { CounterOrder } from "@/lib/counter/types";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ClockTime, ItemList, OrderNote, Ticket, TicketStub } from "./bits";

const BIG = "h-14 text-lg font-semibold [&_svg:not([class*='size-'])]:size-5";

type Common = { order: CounterOrder; now: number; symbol: string; busy: boolean };

const itemCount = (order: CounterOrder) => order.items.reduce((n, i) => n + i.quantity, 0);

// K-03, K-04: a new order. Accept reveals the wait-time presets (one tap
// accepts) and a custom minutes field. Reject asks first.
export function NewOrderTicket({
  order,
  now,
  symbol,
  busy,
  presets,
  fresh,
  onAccept,
  onReject,
}: Common & { presets: number[]; fresh: boolean; onAccept: (minutes: number) => void; onReject: () => void }) {
  const [choosing, setChoosing] = useState(false);
  const [custom, setCustom] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submitCustom(event: FormEvent) {
    event.preventDefault();
    const minutes = Number(custom);
    if (!/^\d+$/.test(custom.trim()) || minutes < 1 || minutes > 240) {
      setError("Enter whole minutes from 1 to 240.");
      return;
    }
    setError(null);
    onAccept(minutes);
  }

  return (
    <Ticket className={cn(fresh && "counter-arrive")} aria-label={`New order, table ${order.table_label}`}>
      <TicketStub label={order.table_label} tone="new" />
      <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
        <div className="flex items-baseline justify-between gap-3 text-(--ink-soft)">
          <span className="flex items-center gap-1.5 text-base font-medium">
            <Clock3 className="size-4" aria-hidden />
            {formatSince(order.created_at, now)}
          </span>
          <span className="font-counter-tight text-2xl font-bold text-(--ink)">{formatPrice(symbol, order.total)}</span>
        </div>
        <ItemList items={order.items} />
        {order.note && <OrderNote note={order.note} />}

        {choosing ? (
          <div className="space-y-3 rounded-lg bg-(--rail)/60 p-3">
            <p className="text-base font-semibold">Ready in how long?</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-2 2xl:grid-cols-4">
              {presets.map((minutes) => (
                <Button
                  key={minutes}
                  className={cn(BIG, "font-counter-tight text-xl")}
                  disabled={busy}
                  onClick={() => onAccept(minutes)}
                >
                  {minutes} min
                </Button>
              ))}
            </div>
            <form onSubmit={submitCustom} className="flex flex-wrap items-start gap-2">
              <label className="sr-only" htmlFor={`custom-${order.id}`}>
                Custom minutes
              </label>
              <input
                id={`custom-${order.id}`}
                inputMode="numeric"
                placeholder="Other"
                value={custom}
                onChange={(e) => setCustom(e.target.value.replace(/[^\d]/g, "").slice(0, 3))}
                aria-invalid={error ? true : undefined}
                className="h-14 w-28 rounded-lg border-2 border-(--rail-deep) bg-(--ticket) px-3 text-xl font-semibold outline-none focus-visible:border-primary aria-invalid:border-(--late)"
              />
              <Button type="submit" variant="outline" className={cn(BIG, "border-2 px-4")} disabled={busy || !custom}>
                Accept {custom ? `${custom} min` : ""}
              </Button>
              <Button type="button" variant="ghost" className={cn(BIG, "ml-auto px-3")} onClick={() => setChoosing(false)}>
                Back
              </Button>
              {error && <p className="w-full text-base font-medium text-(--late)">{error}</p>}
            </form>
          </div>
        ) : (
          <div className="mt-auto flex gap-2">
            <Button className={cn(BIG, "flex-1")} disabled={busy} onClick={() => setChoosing(true)}>
              <Check aria-hidden />
              Accept
            </Button>
            <ConfirmDialog
              trigger={
                <Button variant="outline" className={cn(BIG, "border-2 px-5")} disabled={busy}>
                  Reject
                </Button>
              }
              title={`Reject table ${order.table_label}'s order?`}
              description={`${itemCount(order)} item${itemCount(order) === 1 ? "" : "s"}, ${formatPrice(symbol, order.total)}. The customer will see that the order could not be taken.`}
              confirmLabel="Reject order"
              onConfirm={onReject}
            />
          </div>
        )}
      </div>
    </Ticket>
  );
}

// K-05: an accepted order with its live countdown. Overdue turns red.
export function ProgressTicket({
  order,
  now,
  symbol,
  busy,
  onServe,
  onBump,
  onCancel,
}: Common & { onServe: () => void; onBump: () => void; onCancel: () => void }) {
  const late = isOverdue(order, now);
  const left = remainingMs(order, now);
  const accepted = order.accepted_at ? Date.parse(order.accepted_at) : NaN;
  const total = order.ready_at ? Date.parse(order.ready_at) - accepted : NaN;
  const progress = total > 0 ? Math.min(1, Math.max(0, (now - accepted) / total)) : 1;

  return (
    <Ticket
      className={cn(late && "ring-3 ring-(--late)")}
      aria-label={`Table ${order.table_label}, ${late ? "overdue" : "in progress"}`}
      data-overdue={late || undefined}
    >
      <TicketStub label={order.table_label} tone={late ? "late" : "progress"} />
      <div className={cn("flex min-w-0 flex-1 flex-col gap-3 p-4", late && "bg-(--late-tint)")}>
        <div className="flex items-end justify-between gap-3">
          <div aria-live="off">
            {Number.isNaN(left) ? (
              <p className="text-lg font-semibold">Accepted</p>
            ) : late ? (
              <p className="font-counter-tight text-(--late)">
                <span className="text-5xl font-bold leading-none">{formatClock(left)}</span>
                <span className="ml-2 text-xl font-semibold">late</span>
              </p>
            ) : (
              <p className="font-counter-tight">
                <span className="text-5xl font-bold leading-none">{formatClock(left)}</span>
                <span className="ml-2 text-xl font-semibold text-(--ink-soft)">left</span>
              </p>
            )}
          </div>
          <div className="text-right text-base text-(--ink-soft)">
            {order.ready_at && (
              <p>
                Ready <ClockTime iso={order.ready_at} />
              </p>
            )}
            <p className="font-counter-tight text-xl font-bold text-(--ink)">{formatPrice(symbol, order.total)}</p>
          </div>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-(--rail)" aria-hidden>
          <div
            className={cn("h-full rounded-full transition-[width] duration-1000 ease-linear", late ? "bg-(--late)" : "bg-(--ink)")}
            style={{ width: `${progress * 100}%` }}
          />
        </div>
        <ItemList items={order.items} />
        {order.note && <OrderNote note={order.note} />}
        <div className="mt-auto flex gap-2">
          <Button className={cn(BIG, "flex-1")} disabled={busy} onClick={onServe}>
            <Check aria-hidden />
            Served
          </Button>
          <Button variant="outline" className={cn(BIG, "border-2 px-4")} disabled={busy} onClick={onBump}>
            <AlarmClockPlus aria-hidden />
            +5 min
          </Button>
          <ConfirmDialog
            trigger={
              <Button variant="ghost" className={cn(BIG, "px-3 text-(--ink-soft)")} disabled={busy} aria-label="Cancel order">
                <X aria-hidden />
                <span className="hidden 2xl:inline">Cancel</span>
              </Button>
            }
            title={`Cancel table ${order.table_label}'s order?`}
            description={`${itemCount(order)} item${itemCount(order) === 1 ? "" : "s"}, ${formatPrice(symbol, order.total)}. It is removed from the bill and the customer sees it as cancelled.`}
            confirmLabel="Cancel order"
            onConfirm={onCancel}
          />
        </div>
      </div>
    </Ticket>
  );
}
