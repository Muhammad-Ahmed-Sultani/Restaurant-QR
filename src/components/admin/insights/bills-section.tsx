"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Download, ReceiptText, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatPrice } from "@/lib/format";
import {
  BILL_SORTS,
  billRef,
  formatShortDateYear,
  formatTime,
  formatWeekdayShort,
  type BillSort,
  type BillStatus,
} from "@/lib/insights";
import type { BillRow, BillsPage } from "@/lib/insights-data";
import { BillDialog } from "./bill-dialog";
import { useInsightsNav } from "./insights-shell";
import { StatusBadge } from "./status-badge";

const SELECT_CLASS =
  "h-11 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export type BillFilters = {
  status: BillStatus | null;
  item: string | null;
  q: string;
  /** false when q is not a bill or order number */
  qValid: boolean;
  sort: BillSort;
};

// Bills list (A-06): bill number, date, day, time, items, total, status.
// Search by bill or order number, filter by status and item, sort by time or
// amount, 20 per page. Tapping a bill opens every order in it.
export function BillsSection({
  bills,
  filters,
  itemOptions,
  currency,
  timeZone,
  exportHref,
}: {
  bills: BillsPage;
  filters: BillFilters;
  itemOptions: { key: string; name: string }[];
  currency: string;
  timeZone: string;
  exportHref: string;
}) {
  const { navigate } = useInsightsNav();
  const [search, setSearch] = useState(filters.q);
  const [open, setOpen] = useState<BillRow | null>(null);
  const money = (v: number) => formatPrice(currency, v);

  const pages = Math.max(1, Math.ceil(bills.total / bills.page_size));
  const first = bills.total === 0 ? 0 : (bills.page - 1) * bills.page_size + 1;
  const last = Math.min(bills.total, bills.page * bills.page_size);
  const filtered = Boolean(filters.status || filters.item || filters.q);

  return (
    <section aria-labelledby="bills-title" className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 id="bills-title" className="text-base font-semibold">
            Bills
          </h2>
          <p className="text-sm text-muted-foreground">
            {bills.total === 0
              ? "No bills match."
              : `${bills.total.toLocaleString("en-US")} ${bills.total === 1 ? "bill" : "bills"}, ${money(bills.sales)} in sales${filtered ? " (filtered)" : ""}.`}
          </p>
        </div>
        <Button
          variant="outline"
          className="h-11 gap-2"
          nativeButton={false}
          render={<a href={exportHref} download />}
        >
          <Download aria-hidden />
          Download for Excel
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <form
          role="search"
          className="space-y-1.5 sm:col-span-2 lg:col-span-1"
          onSubmit={(event) => {
            event.preventDefault();
            navigate({ q: search.trim() || null });
          }}
        >
          <Label htmlFor="bill-search">Bill or order number</Label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Input
                id="bill-search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="B-12 or O-40"
                maxLength={30}
                className="h-11 pr-9"
                aria-invalid={!filters.qValid || undefined}
                aria-describedby={!filters.qValid ? "bill-search-error" : undefined}
              />
              {filters.q && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    navigate({ q: null });
                  }}
                  className="absolute top-1/2 right-1 flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
                >
                  <X className="size-4" aria-hidden />
                  <span className="sr-only">Clear search</span>
                </button>
              )}
            </div>
            <Button type="submit" variant="outline" size="icon" className="size-11">
              <Search aria-hidden />
              <span className="sr-only">Search</span>
            </Button>
          </div>
        </form>
        <div className="space-y-1.5">
          <Label htmlFor="bill-status">Status</Label>
          <select
            id="bill-status"
            value={filters.status ?? ""}
            onChange={(event) => navigate({ status: event.target.value || null })}
            className={SELECT_CLASS}
          >
            <option value="">All bills</option>
            <option value="completed">Completed</option>
            <option value="open">Open (table still seated)</option>
            <option value="cancelled">Cancelled (nothing served)</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bill-item">Item</Label>
          <select
            id="bill-item"
            value={filters.item ?? ""}
            onChange={(event) => navigate({ item: event.target.value || null })}
            className={SELECT_CLASS}
          >
            <option value="">All items</option>
            {itemOptions.map((item) => (
              <option key={item.key} value={item.key}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bill-sort">Sort</Label>
          <select
            id="bill-sort"
            value={filters.sort}
            onChange={(event) => navigate({ sort: event.target.value === "time_desc" ? null : event.target.value })}
            className={SELECT_CLASS}
          >
            {BILL_SORTS.map((sort) => (
              <option key={sort.value} value={sort.value}>
                {sort.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {!filters.qValid && (
        <p id="bill-search-error" role="alert" className="text-sm text-destructive">
          Type a bill or order number, for example B-12 or O-40.
        </p>
      )}

      {bills.rows.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-6 py-10 text-center">
          <ReceiptText className="size-6 text-muted-foreground" aria-hidden />
          <p className="font-medium">{filtered ? "No bills match these filters" : "No bills on these dates"}</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            {filtered
              ? "Clear the search or choose All bills and All items."
              : "Bills appear here as soon as customers order. Try another date range."}
          </p>
        </div>
      ) : (
        <>
          {/* Phones: one card per bill. */}
          <ul className="divide-y rounded-lg border md:hidden">
            {bills.rows.map((bill) => (
              <li key={bill.visit_id}>
                <button
                  type="button"
                  onClick={() => setOpen(bill)}
                  className="flex min-h-16 w-full items-center justify-between gap-3 px-3 py-3 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted/60"
                >
                  <span className="min-w-0">
                    <span className="flex items-center gap-2 font-medium">
                      {billRef(bill.ref_no)}
                      <StatusBadge status={bill.status} />
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {formatWeekdayShort(bill.business_date)} {formatShortDateYear(bill.business_date)},{" "}
                      {formatTime(bill.first_at, timeZone)} · {bill.items} {bill.items === 1 ? "item" : "items"}
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{money(bill.sales)}</span>
                </button>
              </li>
            ))}
          </ul>

          {/* Laptop: table. */}
          <div className="hidden overflow-x-auto rounded-lg border md:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted">
                <tr>
                  <th scope="col" className="px-3 py-2.5 font-medium">Bill</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Date</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Day</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Time</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">Items</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">Total</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {bills.rows.map((bill) => (
                  <tr key={bill.visit_id} className="cursor-pointer hover:bg-muted/60" onClick={() => setOpen(bill)}>
                    <td className="px-3 py-1">
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          setOpen(bill);
                        }}
                        className="min-h-10 rounded-md font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        {billRef(bill.ref_no)}
                        <span className="sr-only">, open bill</span>
                      </button>
                      {bill.is_sample && <span className="ml-2 text-xs text-muted-foreground">sample</span>}
                    </td>
                    <td className="px-3 py-1 whitespace-nowrap">{formatShortDateYear(bill.business_date)}</td>
                    <td className="px-3 py-1">{formatWeekdayShort(bill.business_date)}</td>
                    <td className="px-3 py-1 whitespace-nowrap">{formatTime(bill.first_at, timeZone)}</td>
                    <td className="px-3 py-1 text-right tabular-nums">{bill.items}</td>
                    <td className="px-3 py-1 text-right font-medium tabular-nums">{money(bill.sales)}</td>
                    <td className="px-3 py-1">
                      <StatusBadge status={bill.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              Showing {first.toLocaleString("en-US")}–{last.toLocaleString("en-US")} of {bills.total.toLocaleString("en-US")}
            </p>
            {pages > 1 && (
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  className="h-11 gap-1"
                  disabled={bills.page <= 1}
                  onClick={() => navigate({ page: bills.page - 1 > 1 ? String(bills.page - 1) : null })}
                >
                  <ChevronLeft aria-hidden />
                  Previous
                </Button>
                <span className="text-sm tabular-nums">
                  Page {bills.page} of {pages}
                </span>
                <Button
                  variant="outline"
                  className="h-11 gap-1"
                  disabled={bills.page >= pages}
                  onClick={() => navigate({ page: String(bills.page + 1) })}
                >
                  Next
                  <ChevronRight aria-hidden />
                </Button>
              </div>
            )}
          </div>
        </>
      )}

      <BillDialog bill={open} onClose={() => setOpen(null)} currency={currency} timeZone={timeZone} />
    </section>
  );
}
