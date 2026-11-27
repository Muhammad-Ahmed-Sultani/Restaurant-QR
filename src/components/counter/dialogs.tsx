"use client";

import { useState, type ReactNode } from "react";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "@/components/ui/alert-dialog";
import type { OpenOrderRef } from "@/lib/counter/types";
import { formatPrice } from "@/lib/format";
import { CounterButton, plural } from "./bits";

// Counter confirmation dialog: big type, two clear buttons. The safe choice
// is on the left and has the focus; the destructive one is red and says
// exactly what it does.
export function ConfirmAction({
  open,
  onOpenChange,
  title,
  description,
  keepLabel,
  confirmLabel,
  busy = false,
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  keepLabel: string;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  children?: ReactNode;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="counter gap-5 rounded-2xl bg-(--surface) p-6 text-(--ink) ring-(--line) data-[size=default]:max-w-[calc(100%-2rem)] data-[size=default]:sm:max-w-lg">
        <div className="space-y-2">
          <AlertDialogTitle className="text-[1.6rem] leading-tight font-bold">{title}</AlertDialogTitle>
          <AlertDialogDescription className="text-[17px] leading-relaxed text-balance text-(--ink-soft) md:text-pretty">
            {description}
          </AlertDialogDescription>
        </div>
        {children}
        <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <CounterButton variant="outline" autoFocus onClick={() => onOpenChange(false)}>
            {keepLabel}
          </CounterButton>
          <CounterButton
            className="bg-(--late) hover:bg-(--late)/90 disabled:bg-(--late)/50"
            pending={busy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </CounterButton>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** `changed`: the server refused because the list was out of date (a new order arrived). */
export type CloseRequest = { visitId: string; tableLabel: string; orders: OpenOrderRef[]; changed: boolean };

// SRS 8: closing a table with orders that are not served needs an explicit
// confirmation, and only the orders listed here are cancelled. If another
// order arrives meanwhile, the server refuses and this dialog shows the new list.
export function CloseTableDialog({
  request,
  symbol,
  busy,
  onConfirm,
  onDismiss,
}: {
  request: CloseRequest | null;
  symbol: string;
  busy: boolean;
  onConfirm: (request: CloseRequest) => void;
  onDismiss: () => void;
}) {
  // Keep the last request on screen while the dialog animates closed.
  const [shown, setShown] = useState(request);
  if (request && request !== shown) setShown(request);
  const count = shown?.orders.length ?? 0;
  return (
    <ConfirmAction
      open={request !== null}
      onOpenChange={(open) => !open && onDismiss()}
      title={shown ? `Table ${shown.tableLabel} has ${plural(count, "order")} not served` : ""}
      description={`Closing the table cancels ${count === 1 ? "this order" : "these orders"}. The table then starts fresh for the next guests.`}
      keepLabel="Keep table open"
      confirmLabel={count === 1 ? "Cancel order and close" : `Cancel ${count} orders and close`}
      busy={busy}
      onConfirm={() => request && onConfirm(request)}
    >
      {shown?.changed && (
        <p role="alert" className="rounded-xl bg-(--note) px-4 py-3 text-base font-semibold text-(--note-ink)">
          The list changed while this was open. Check it again before closing.
        </p>
      )}
      {shown && (
        <ul className="divide-y divide-(--line) rounded-xl border border-(--line) text-base">
          {shown.orders.map((order) => (
            <li key={order.id} className="flex items-baseline justify-between gap-3 px-4 py-3">
              <span className="min-w-0">
                <span className="block font-semibold">{order.status === "pending" ? "New, not accepted" : "In progress"}</span>
                {order.summary && <span className="block text-(--ink-soft)">{order.summary}</span>}
              </span>
              <span className="font-counter-tight shrink-0 text-lg font-semibold">{formatPrice(symbol, order.total)}</span>
            </li>
          ))}
        </ul>
      )}
    </ConfirmAction>
  );
}
