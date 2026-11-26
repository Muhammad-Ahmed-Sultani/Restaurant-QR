import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import { formatPrice } from "@/lib/format";
import { averageBill, percentChange } from "@/lib/insights";
import type { InsightsSummary } from "@/lib/insights-data";
import { cn } from "@/lib/utils";

// Summary cards (A-06): sales, bills, orders and average bill, each compared
// with the previous period of the same length. Cancelled and rejected orders
// sit underneath, never inside the sales figure.
export function SummaryCards({
  current,
  previous,
  currency,
  previousLabel,
}: {
  current: InsightsSummary;
  previous: InsightsSummary;
  currency: string;
  /** "yesterday", "the 7 days before" ... */
  previousLabel: string;
}) {
  const money = (value: number) => formatPrice(currency, value);
  const count = (value: number) => value.toLocaleString("en-US");
  const average = averageBill(current.sales, current.bills);
  const previousAverage = averageBill(previous.sales, previous.bills);
  const lost = current.cancelled_orders + current.rejected_orders;
  const lostValue = current.cancelled_value + current.rejected_value;

  return (
    <section aria-label="Summary" className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-xl bg-primary p-5 text-primary-foreground sm:col-span-3 lg:col-span-2">
          <p className="text-sm font-medium opacity-90">Total sales</p>
          <p className="mt-2 text-5xl font-semibold tracking-tight">{money(current.sales)}</p>
          <Change current={current.sales} previous={previous.sales} shown={money(previous.sales)} label={previousLabel} inverse />
          <p className="mt-3 text-sm opacity-90">
            From {count(current.items)} {current.items === 1 ? "item" : "items"} served
          </p>
        </div>
        <Stat
          label="Bills"
          value={count(current.bills)}
          hint="Bills with at least one served order"
          change={<Change current={current.bills} previous={previous.bills} shown={count(previous.bills)} label={previousLabel} />}
        />
        <Stat
          label="Orders"
          value={count(current.orders)}
          hint="Served orders. One table can place several."
          change={<Change current={current.orders} previous={previous.orders} shown={count(previous.orders)} label={previousLabel} />}
        />
        <Stat
          label="Average bill"
          value={money(average)}
          hint="Total sales divided by bills"
          change={<Change current={average} previous={previousAverage} shown={money(previousAverage)} label={previousLabel} />}
        />
      </div>

      <div className="flex flex-col gap-1 rounded-xl border bg-card px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
        <p>
          <span className="font-medium">Cancelled or rejected: </span>
          {lost === 0 ? (
            "none"
          ) : (
            <>
              {count(lost)} {lost === 1 ? "order" : "orders"} worth {money(lostValue)}
              <span className="text-muted-foreground">
                {" "}
                ({count(current.cancelled_orders)} cancelled, {count(current.rejected_orders)} rejected)
              </span>
            </>
          )}
        </p>
        <p className="text-muted-foreground">
          {current.open_orders > 0
            ? `${count(current.open_orders)} ${current.open_orders === 1 ? "order is" : "orders are"} not served yet and not counted.`
            : "Not part of total sales."}
        </p>
      </div>
    </section>
  );
}

function Stat({ label, value, hint, change }: { label: string; value: string; hint: string; change: React.ReactNode }) {
  return (
    <div className="flex flex-col rounded-xl border bg-card p-5">
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      <p className="mt-2 text-[1.75rem] leading-tight font-semibold tracking-tight whitespace-nowrap">{value}</p>
      <div className="mt-auto pt-2">{change}</div>
      <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

// "12% more" with "than yesterday (Rs 45,000)" underneath. `inverse`: drawn on
// the coloured sales card, so it keeps the card's text colour.
function Change({
  current,
  previous,
  shown,
  label,
  inverse = false,
}: {
  current: number;
  previous: number;
  /** The previous value, formatted. */
  shown: string;
  /** "yesterday", "the 7 days before" ... */
  label: string;
  inverse?: boolean;
}) {
  const change = percentChange(current, previous);
  const rounded = change === null ? null : Math.round(change);

  let icon = <Minus className="size-4" aria-hidden />;
  let headline: string;
  let detail = `than ${label} (${shown})`;
  let tone = inverse ? "" : "text-muted-foreground";
  if (rounded === null) {
    headline = "No comparison";
    detail = `nothing ${label}`;
  } else if (rounded === 0) {
    headline = "About the same";
    detail = `as ${label} (${shown})`;
  } else if (rounded > 0) {
    icon = <TrendingUp className="size-4" aria-hidden />;
    headline = `${rounded}% more`;
    if (!inverse) tone = "text-emerald-700 dark:text-emerald-400";
  } else {
    icon = <TrendingDown className="size-4" aria-hidden />;
    headline = `${Math.abs(rounded)}% less`;
    if (!inverse) tone = "text-rose-700 dark:text-rose-400";
  }

  return (
    <p className="mt-2 text-sm">
      <span className={cn("flex items-center gap-1.5 font-medium", tone)}>
        {icon}
        {headline}
      </span>
      <span className={cn("block text-xs", inverse ? "opacity-85" : "text-muted-foreground")}>{detail}</span>
    </p>
  );
}
