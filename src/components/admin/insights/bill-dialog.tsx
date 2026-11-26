"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { getBillDetail } from "@/app/admin/insights/actions";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatPrice } from "@/lib/format";
import {
  ORDER_STATUS_LABEL,
  billRef,
  billTotals,
  formatLongDate,
  formatTime,
  lineTotal,
  orderRef,
  orderTotal,
} from "@/lib/insights";
import type { BillDetail, BillRow } from "@/lib/insights-data";
import { cn } from "@/lib/utils";
import { StatusBadge } from "./status-badge";

type Loaded = { id: string; bill: BillDetail } | { id: string; error: string };

// Every order of one bill: reference, time, items, quantities, unit prices and
// totals. Cancelled and rejected orders are shown but not counted.
export function BillDialog({
  bill,
  onClose,
  currency,
  timeZone,
}: {
  bill: BillRow | null;
  onClose: () => void;
  currency: string;
  timeZone: string;
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const money = (v: number) => formatPrice(currency, v);
  const visitId = bill?.visit_id ?? null;

  useEffect(() => {
    if (!visitId) return;
    let cancelled = false;
    getBillDetail(visitId)
      .then((result) => {
        if (cancelled) return;
        setLoaded(result.ok ? { id: visitId, bill: result.bill } : { id: visitId, error: result.error });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ id: visitId, error: "The bill could not be loaded. Please try again." });
      });
    return () => {
      cancelled = true;
    };
  }, [visitId]);

  const current = loaded && loaded.id === visitId ? loaded : null;
  const detail = current && "bill" in current ? current.bill : null;
  const totals = detail ? billTotals(detail.orders) : null;

  return (
    <Dialog open={bill !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        {bill && (
          <>
            <DialogHeader>
              <DialogTitle className="flex flex-wrap items-center gap-2 text-lg">
                Bill {billRef(bill.ref_no)}
                <StatusBadge status={bill.status} />
              </DialogTitle>
              <DialogDescription>
                {formatLongDate(bill.business_date)}, first order at {formatTime(bill.first_at, timeZone)}
                {bill.is_sample ? " (sample data)" : ""}
              </DialogDescription>
            </DialogHeader>

            {!current && (
              <p className="flex items-center gap-2 py-6 text-muted-foreground" role="status">
                <Loader2 className="size-4 animate-spin" aria-hidden />
                Loading the bill
              </p>
            )}
            {current && "error" in current && (
              <p role="alert" className="py-4 text-destructive">
                {current.error}
              </p>
            )}

            {detail && totals && (
              <div className="space-y-4">
                {detail.orders.map((order) => {
                  const counted = order.status === "served";
                  return (
                    <section key={order.id} className="rounded-lg border">
                      <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/50 px-3 py-2">
                        <p className="font-medium">
                          Order {orderRef(order.ref_no)}
                          <span className="font-normal text-muted-foreground">, {formatTime(order.created_at, timeZone)}</span>
                        </p>
                        <span
                          className={cn(
                            "text-xs font-medium",
                            counted ? "text-muted-foreground" : "text-destructive",
                            (order.status === "pending" || order.status === "accepted") && "text-amber-700 dark:text-amber-400",
                          )}
                        >
                          {ORDER_STATUS_LABEL[order.status]}
                          {!counted && " · not counted"}
                        </span>
                      </header>
                      <table className={cn("w-full text-sm", !counted && "text-muted-foreground")}>
                        <thead className="sr-only">
                          <tr>
                            <th scope="col">Item</th>
                            <th scope="col">Quantity and unit price</th>
                            <th scope="col">Line total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {order.items.map((line, index) => (
                            <tr key={index} className="align-top">
                              <td className="px-3 pt-2">{line.name}</td>
                              <td className="px-3 pt-2 text-right whitespace-nowrap text-muted-foreground tabular-nums">
                                {line.quantity} × {money(line.unit_price)}
                              </td>
                              <td className="px-3 pt-2 text-right whitespace-nowrap tabular-nums">{money(lineTotal(line))}</td>
                            </tr>
                          ))}
                          <tr>
                            <td colSpan={2} className="px-3 pt-2 pb-2.5 text-right text-muted-foreground">
                              Order total
                            </td>
                            <td className={cn("px-3 pt-2 pb-2.5 text-right font-medium tabular-nums", !counted && "line-through")}>
                              {money(orderTotal(order.items))}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </section>
                  );
                })}

                <div className="space-y-1 rounded-lg bg-muted/60 px-3 py-3">
                  <p className="flex items-baseline justify-between gap-3 text-base font-semibold">
                    <span>Bill total</span>
                    <span className="tabular-nums">{money(totals.sales)}</span>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {totals.items} {totals.items === 1 ? "item" : "items"} from {totals.servedOrders} served{" "}
                    {totals.servedOrders === 1 ? "order" : "orders"}.
                    {totals.cancelledOrders > 0 &&
                      ` ${totals.cancelledOrders} cancelled or rejected (${money(totals.cancelledValue)}) not included.`}
                    {totals.openOrders > 0 && ` ${totals.openOrders} not served yet.`}
                  </p>
                </div>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
