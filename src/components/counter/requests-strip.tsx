"use client";

import { Banknote, BellRing, Check, ConciergeBell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatSince } from "@/lib/counter-board";
import type { CounterRequest } from "@/lib/counter/types";
import { formatPrice } from "@/lib/format";
import type { RequestType } from "@/lib/service-board";
import { cn } from "@/lib/utils";

const MINUTE = 60_000;
const LONG_WAIT_MIN = 3;

const TYPE: Record<RequestType, { label: string; icon: React.ReactNode; className: string }> = {
  waiter: {
    label: "Waiter",
    icon: <ConciergeBell className="size-6" aria-hidden />,
    className: "bg-(--waiter) text-(--waiter-ink)",
  },
  bill: {
    label: "Bill",
    icon: <Banknote className="size-6" aria-hidden />,
    className: "bg-(--bill) text-(--bill-ink)",
  },
};

// K-07: open waiter and bill requests, oldest first, in an amber band under
// the header (it stays on screen while the columns scroll). Nothing at all
// when there are none.
export function RequestsStrip({
  requests,
  now,
  totals,
  symbol,
  busy,
  fresh,
  onSeen,
}: {
  requests: CounterRequest[];
  now: number;
  /** Running total per visit id, shown on bill requests. */
  totals: ReadonlyMap<string, number>;
  symbol: string;
  busy: ReadonlySet<string>;
  fresh: ReadonlySet<string>;
  onSeen: (request: CounterRequest) => void;
}) {
  if (requests.length === 0) return null;
  return (
    <section
      aria-label="Requests"
      className="border-b-2 border-(--request-edge) bg-(--request-strip) px-4 py-2.5 sm:px-5"
    >
      <div className="flex items-center gap-3 overflow-x-auto pb-0.5">
        <h2 className="flex shrink-0 items-center gap-2 pr-1 text-lg font-bold text-(--waiter-ink)">
          <BellRing className="size-6" aria-hidden />
          Requests
          <span className="font-counter-tight grid h-7 min-w-7 place-items-center rounded-full bg-(--waiter-ink) px-2 text-lg text-white">
            {requests.length}
          </span>
        </h2>
        <ol className="flex gap-2.5">
          {requests.map((request) => {
            const type = TYPE[request.type];
            const waited = Math.floor((now - Date.parse(request.created_at)) / MINUTE);
            const total = request.type === "bill" ? totals.get(request.visit_id) : undefined;
            return (
              <li
                key={request.id}
                aria-label={`Table ${request.table_label}: ${type.label}`}
                className={cn(
                  "flex shrink-0 items-stretch overflow-hidden rounded-xl bg-(--ticket) shadow-[0_1px_0_var(--rail-deep),0_6px_14px_-8px_rgb(26_34_48/0.4)]",
                  fresh.has(request.id) && "counter-arrive",
                )}
              >
                <div className={cn("flex w-[76px] flex-col items-center justify-center gap-0.5 px-2 text-sm font-bold", type.className)}>
                  {type.icon}
                  {type.label}
                </div>
                <div className="flex flex-col justify-center px-3 py-1.5">
                  <p className="font-counter-tight text-3xl leading-none font-bold">{request.table_label}</p>
                  <p
                    className={cn(
                      "mt-1 text-sm font-medium whitespace-nowrap",
                      waited >= LONG_WAIT_MIN ? "font-semibold text-(--late)" : "text-(--ink-soft)",
                    )}
                  >
                    {waited < 1 ? "just now" : `waiting ${formatSince(request.created_at, now)}`}
                  </p>
                </div>
                {total !== undefined && (
                  <div className="flex flex-col justify-center border-l border-(--rule) px-3 text-right">
                    <p className="text-xs font-medium text-(--ink-soft)">Total</p>
                    <p className="font-counter-tight text-2xl leading-none font-bold">{formatPrice(symbol, total)}</p>
                  </div>
                )}
                <div className="flex items-center py-2 pr-2 pl-1">
                  <Button
                    className="h-12 gap-1.5 px-4 text-base font-semibold [&_svg]:size-5"
                    disabled={busy.has(`request:${request.id}`)}
                    onClick={() => onSeen(request)}
                    aria-label={`Seen: table ${request.table_label} ${type.label.toLowerCase()}`}
                  >
                    <Check aria-hidden />
                    Seen
                  </Button>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
