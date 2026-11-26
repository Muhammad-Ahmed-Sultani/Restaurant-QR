import type { ReactNode } from "react";
import { BarChart3 } from "lucide-react";
import { formatPrice } from "@/lib/format";
import {
  WEEKDAY_NAMES,
  addDays,
  formatHour,
  formatLongDate,
  formatMonth,
  formatShortDate,
  formatShortRange,
  formatWeekdayShort,
  type Group,
} from "@/lib/insights";
import type { InsightsReport } from "@/lib/insights-data";
import { ColumnChart, tickEvery, type Column } from "./column-chart";
import { GroupToggle } from "./group-toggle";

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

export function ChartCard({
  title,
  explanation,
  action,
  children,
  table,
}: {
  title: string;
  explanation: string;
  action?: ReactNode;
  children: ReactNode;
  table?: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4 rounded-xl border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="max-w-prose text-sm text-muted-foreground">{explanation}</p>
        </div>
        {action}
      </div>
      {children}
      {table && (
        <details className="group text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center text-muted-foreground hover:text-foreground">
            See the numbers
          </summary>
          <div className="max-h-72 overflow-auto rounded-lg border">{table}</div>
        </details>
      )}
    </section>
  );
}

function ChartEmpty({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-52 flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-center text-sm text-muted-foreground">
      <BarChart3 className="size-6" aria-hidden />
      <p className="max-w-xs px-4">{children}</p>
    </div>
  );
}

function NumbersTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="w-full text-left text-sm">
      <thead className="sticky top-0 bg-muted">
        <tr>
          {head.map((h, i) => (
            <th key={h} scope="col" className={`px-3 py-2 font-medium ${i > 0 ? "text-right" : ""}`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y">
        {rows.map((row, r) => (
          <tr key={r}>
            {row.map((cell, i) => (
              <td key={i} className={`px-3 py-1.5 ${i > 0 ? "text-right tabular-nums" : ""}`}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// --- Sales over time ------------------------------------------------------------------

export function SalesOverTime({
  series,
  group,
  currency,
  startHourLabel,
}: {
  series: InsightsReport["series"];
  group: Group;
  currency: string;
  startHourLabel: string;
}) {
  const money = (v: number) => formatPrice(currency, v);
  const multiYear = series.length > 0 && series[0].start.slice(0, 4) !== series[series.length - 1].end.slice(0, 4);
  // A month cut short by the range is named by its real dates ("29 – 31 Aug").
  const wholeMonth = (b: { start: string; end: string }) => b.start.endsWith("-01") && addDays(b.end, 1).endsWith("-01");
  const name = (b: { start: string; end: string }) =>
    group === "day"
      ? formatLongDate(b.start)
      : group === "week" || !wholeMonth(b)
        ? formatShortRange({ from: b.start, to: b.end })
        : formatMonth(b.start);
  const label = (b: { start: string }) => {
    if (group === "month") return multiYear ? formatMonth(b.start).replace(/^(\w{3})\w*/, "$1") : formatMonth(b.start).slice(0, 3);
    if (group === "day" && series.length <= 7) return `${formatWeekdayShort(b.start)} ${Number(b.start.slice(8))}`;
    return formatShortDate(b.start);
  };
  const isTick = tickEvery(series.length, 7);
  const columns: Column[] = series.map((b, i) => ({
    key: b.start,
    label: label(b),
    tick: isTick(i),
    value: b.sales,
    valueLabel: money(b.sales),
    tooltip: `${name(b)}: ${money(b.sales)} from ${plural(b.bills, "bill", "bills")}`,
  }));
  const unit = group === "day" ? "day" : group === "week" ? "week (Monday to Sunday)" : "month";

  return (
    <ChartCard
      title="Sales over time"
      explanation={`Sales for each ${unit}. A day runs from ${startHourLabel} to ${startHourLabel}, and a bill counts on the day its first order was placed.`}
      action={<GroupToggle group={group} />}
      table={
        <NumbersTable
          head={[group === "day" ? "Day" : group === "week" ? "Week" : "Month", "Sales", "Bills", "Orders"]}
          rows={series.map((b) => [name(b), money(b.sales), b.bills, b.orders])}
        />
      }
    >
      {series.every((b) => b.sales === 0) ? (
        <ChartEmpty>No sales on these dates yet.</ChartEmpty>
      ) : (
        <ColumnChart columns={columns} title={`Sales per ${group}`} />
      )}
    </ChartCard>
  );
}

// --- Busiest hours -----------------------------------------------------------------------

export function BusiestHours({ hours, currency }: { hours: InsightsReport["hours"]; currency: string }) {
  const money = (v: number) => formatPrice(currency, v);
  const span = (h: number) => `${formatHour(h)} – ${formatHour(h + 1)}`;
  const busiest = hours.reduce((best, h) => (h.orders > best.orders ? h : best), { hour: -1, orders: 0, sales: 0 });
  const columns: Column[] = hours.map((h) => ({
    key: String(h.hour),
    label: formatHour(h.hour),
    tick: h.hour % 4 === 0,
    value: h.orders,
    valueLabel: String(h.orders),
    tooltip: `${span(h.hour)}: ${plural(h.orders, "order", "orders")}, ${money(h.sales)}`,
  }));

  return (
    <ChartCard
      title="Busiest hours"
      explanation={
        busiest.orders > 0
          ? `Served orders by the time they were placed, all days added together. Busiest: ${span(busiest.hour)}.`
          : "Served orders by the time they were placed, all days added together."
      }
      table={
        <NumbersTable
          head={["Hour", "Orders", "Sales"]}
          rows={hours.filter((h) => h.orders > 0).map((h) => [span(h.hour), h.orders, money(h.sales)])}
        />
      }
    >
      {busiest.orders === 0 ? (
        <ChartEmpty>No served orders on these dates yet.</ChartEmpty>
      ) : (
        <ColumnChart columns={columns} title="Orders per hour of the day" />
      )}
    </ChartCard>
  );
}

// --- Busiest days of the week ---------------------------------------------------------

export function BusiestDays({
  weekdays,
  currency,
  rangeDays,
}: {
  weekdays: InsightsReport["weekdays"];
  currency: string;
  rangeDays: number;
}) {
  const money = (v: number) => formatPrice(currency, v);
  const rows = weekdays.map((w) => ({ ...w, name: WEEKDAY_NAMES[w.dow - 1], average: w.days > 0 ? w.sales / w.days : 0 }));
  const busiest = rows.reduce((best, w) => (w.average > best.average ? w : best), rows[0]);
  const columns: Column[] = rows.map((w) => ({
    key: String(w.dow),
    label: w.name.slice(0, 3),
    tick: true,
    value: Math.round(w.average),
    valueLabel: money(Math.round(w.average)),
    tooltip:
      w.days === 0
        ? `${w.name}: not in these dates`
        : `${w.name}: ${money(Math.round(w.average))} on average (${plural(w.days, w.name, `${w.name}s`)}, ${money(w.sales)} in total)`,
  }));
  const tooShort = rangeDays < 7;

  return (
    <ChartCard
      title="Busiest days of the week"
      explanation={
        tooShort
          ? "Average sales on each day of the week."
          : `Average sales on each day of the week${busiest && busiest.average > 0 ? `. Busiest: ${busiest.name}.` : "."}`
      }
      table={
        tooShort ? undefined : (
          <NumbersTable
            head={["Day", "Average sales", "Days", "Total sales", "Bills"]}
            rows={rows.map((w) => [w.name, money(Math.round(w.average)), w.days, money(w.sales), w.bills])}
          />
        )
      }
    >
      {tooShort ? (
        <ChartEmpty>Choose at least one week (for example This month) to compare the days of the week.</ChartEmpty>
      ) : rows.every((w) => w.sales === 0) ? (
        <ChartEmpty>No sales on these dates yet.</ChartEmpty>
      ) : (
        <ColumnChart columns={columns} title="Average sales per day of the week" />
      )}
    </ChartCard>
  );
}
