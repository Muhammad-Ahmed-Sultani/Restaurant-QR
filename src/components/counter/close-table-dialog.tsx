"use client";

import { useState } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { OpenOrderRef } from "@/lib/counter/types";
import { formatPrice } from "@/lib/format";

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
    <AlertDialog open={request !== null} onOpenChange={(open) => !open && onDismiss()}>
      <AlertDialogContent className="counter sm:max-w-lg">
        {shown && (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle className="text-2xl">
                Table {shown.tableLabel} has {count} order{count === 1 ? "" : "s"} not served
              </AlertDialogTitle>
              <AlertDialogDescription className="text-base">
                Closing the table cancels {count === 1 ? "this order" : "these orders"}. The table then starts fresh for the
                next guests.
              </AlertDialogDescription>
            </AlertDialogHeader>
            {shown.changed && (
              <p role="alert" className="rounded-lg bg-(--note) px-3 py-2.5 text-base font-semibold text-(--note-ink)">
                The list changed while this was open. Check it again before closing.
              </p>
            )}
            <ul className="divide-y rounded-lg border text-base">
              {shown.orders.map((order) => (
                <li key={order.id} className="flex items-baseline justify-between gap-3 px-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block font-semibold">{order.status === "pending" ? "New, not accepted" : "In progress"}</span>
                    {order.summary && <span className="block text-muted-foreground">{order.summary}</span>}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatPrice(symbol, order.total)}</span>
                </li>
              ))}
            </ul>
            <AlertDialogFooter>
              <AlertDialogCancel className="h-12 text-base">Keep table open</AlertDialogCancel>
              <Button variant="destructive" className="h-12 text-base font-semibold" disabled={busy} onClick={() => request && onConfirm(request)}>
                Cancel {count === 1 ? "order" : `${count} orders`} and close
              </Button>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
