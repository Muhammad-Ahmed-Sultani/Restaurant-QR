import { formatCompact, niceTicks } from "@/lib/insights";
import { cn } from "@/lib/utils";

// A single-series column chart in plain HTML and CSS (no chart library).
//   * Columns up to 24px wide, rounded at the top, square at the baseline.
//   * Hairline gridlines with clean ticks (0 / 2,500 / 5,000 ...).
//   * Hover or keyboard focus on a column shows its tooltip; the tallest
//     column carries a direct label. Every value is also in "See the numbers".
export type Column = {
  key: string;
  /** Axis label (only shown when `tick` is true). */
  label: string;
  tick: boolean;
  value: number;
  /** Shown on hover/focus and read by screen readers, e.g. "Sat 21 Nov: Rs 52,000 from 41 bills". */
  tooltip: string;
  /** Short value for the direct label on the tallest column. */
  valueLabel: string;
};

export function ColumnChart({ columns, title }: { columns: Column[]; title: string }) {
  const max = Math.max(0, ...columns.map((c) => c.value));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1] || 1;
  const peak = max > 0 ? columns.findIndex((c) => c.value === max) : -1;
  const edge = Math.max(1, Math.floor(columns.length / 4));

  return (
    <div role="group" aria-label={title}>
      <div className="relative h-52 pl-11">
        {ticks.map((tick) => (
          <div
            key={tick}
            className="absolute right-0 left-11 border-t border-border"
            style={{ bottom: `${(tick / top) * 100}%` }}
            aria-hidden
          >
            <span className="absolute -left-11 w-9 -translate-y-1/2 text-right text-[11px] text-muted-foreground tabular-nums">
              {formatCompact(tick)}
            </span>
          </div>
        ))}
        <div className="absolute inset-y-0 right-0 left-11 flex items-end gap-0.5">
          {columns.map((column, index) => {
            const height = (column.value / top) * 100;
            const align = index < edge ? "left-0" : index >= columns.length - edge ? "right-0" : "left-1/2 -translate-x-1/2";
            return (
              <div
                key={column.key}
                tabIndex={0}
                aria-label={column.tooltip}
                className="group relative flex h-full min-w-0 flex-1 items-end justify-center rounded-sm outline-none hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <div
                  className={cn("w-full max-w-6 rounded-t bg-primary transition-opacity group-hover:opacity-80", column.value > 0 && "min-h-0.5")}
                  style={{ height: `${height}%` }}
                />
                {index === peak && (
                  <span
                    className="pointer-events-none absolute left-1/2 -translate-x-1/2 text-[11px] font-medium whitespace-nowrap text-foreground group-hover:invisible group-focus-visible:invisible"
                    style={{ bottom: `calc(${height}% + 4px)` }}
                    aria-hidden
                  >
                    {column.valueLabel}
                  </span>
                )}
                <span
                  role="tooltip"
                  className={cn(
                    "pointer-events-none absolute z-10 hidden w-max max-w-56 rounded-lg border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-md group-hover:block group-focus-visible:block",
                    align,
                  )}
                  style={{ bottom: `calc(${Math.min(height, 85)}% + 8px)` }}
                >
                  {column.tooltip}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex gap-0.5 pt-1.5 pl-11" aria-hidden>
        {columns.map((column) => (
          <span key={column.key} className="relative h-4 min-w-0 flex-1">
            {column.tick && (
              <span className="absolute left-1/2 -translate-x-1/2 text-[11px] whitespace-nowrap text-muted-foreground">
                {column.label}
              </span>
            )}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Pick about `count` evenly spaced axis labels out of `total` columns. */
export function tickEvery(total: number, count: number): (index: number) => boolean {
  const step = Math.max(1, Math.ceil(total / count));
  return (index) => index % step === 0;
}
