"use client";

import { useCallback, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { BellRing, ChefHat, Inbox, Armchair } from "lucide-react";
import { toast } from "sonner";
import { accept, bump, cancel, closeTable, reject, serve } from "@/app/counter/actions";
import { DEFAULT_BRAND } from "@/components/customer/brand";
import { isHexColor, readableForeground } from "@/lib/color";
import {
  detectCustomerCancels,
  detectNewPending,
  inProgress,
  newOrders,
  visitSummaries,
  type VisitSummary,
} from "@/lib/counter-board";
import type { CounterOrder, CounterResult, CounterState, OpenOrderRef } from "@/lib/counter/types";
import type { StaffRole } from "@/lib/staff-roles";
import { cn } from "@/lib/utils";
import { EmptyState } from "./bits";
import { CloseTableDialog, type CloseRequest } from "./close-table-dialog";
import { ConnectionBanner, CounterHeader, linkState } from "./header";
import { StartShift } from "./start-shift";
import { TableCard } from "./table-card";
import { NewOrderTicket, ProgressTicket } from "./tickets";
import { useCounterState } from "./use-counter-state";
import { useShift } from "./use-shift";

type Pane = "new" | "progress" | "tables";
const OFFLINE_ERROR = "Could not reach the server. Check the connection and try again.";

const summary = (o: CounterOrder) => o.items.map((i) => `${i.quantity}× ${i.name}`).join(", ");
const openRef = (o: CounterOrder): OpenOrderRef => ({ id: o.id, status: o.status, total: o.total, summary: summary(o) });

export function CounterApp({ initial, staff }: { initial: CounterState; staff: { name: string; role: StaffRole } }) {
  const shift = useShift();
  const [freshIds, setFreshIds] = useState<ReadonlySet<string>>(new Set());
  // Every order id known so far. Orders already there when the page loads, or
  // that arrive before "Start shift", never ring.
  const seen = useRef<Set<string>>(new Set(initial.orders.map((o) => o.id)));
  const startedRef = useRef(false);
  const { chime } = shift;

  const onChange = useCallback(
    (previous: CounterState, next: CounterState) => {
      const { fresh, seen: nextSeen } = detectNewPending(seen.current, next.orders);
      seen.current = nextSeen;
      if (fresh.length > 0 && startedRef.current) {
        chime(fresh.length);
        setFreshIds(new Set(fresh));
      }
      for (const order of detectCustomerCancels(previous.orders, next.orders)) {
        toast.info(`Table ${order.table_label} cancelled their new order.`, { duration: 8_000 });
      }
    },
    [chime],
  );

  const { data, now, connection, online, fetchFailed, refresh, patchOrder, toLogin } = useCounterState(initial, onChange);
  const [pane, setPane] = useState<Pane>("new");
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [closeRequest, setCloseRequest] = useState<CloseRequest | null>(null);

  const symbol = data.restaurant.currency_symbol;
  const pending = useMemo(() => newOrders(data.orders), [data.orders]);
  const cooking = useMemo(() => inProgress(data.orders, now), [data.orders, now]);
  const tables = useMemo(() => visitSummaries(data.visits, data.orders), [data.visits, data.orders]);
  const link = linkState(online, connection, fetchFailed);

  // Runs one counter action: one at a time per order/table, friendly errors,
  // and always a refetch afterwards so every screen converges on the truth.
  async function act(key: string, call: () => Promise<CounterResult>, onOk?: (r: CounterResult & { ok: true }) => void) {
    if (busy.has(key)) return null;
    setBusy((b) => new Set(b).add(key));
    let result: CounterResult;
    try {
      result = await call();
    } catch {
      result = { ok: false, code: "error", error: OFFLINE_ERROR };
    }
    if (result.ok) onOk?.(result);
    else if (result.code === "session") toLogin();
    else if (result.code !== "open_orders") toast.error(result.error);
    setBusy((b) => {
      const next = new Set(b);
      next.delete(key);
      return next;
    });
    void refresh();
    return result;
  }

  const done = (id: string, patch: Partial<CounterOrder>) => () => patchOrder(id, patch);

  function requestClose(visit: VisitSummary) {
    const unserved = visit.unserved.map(openRef);
    if (unserved.length > 0) {
      setCloseRequest({ visitId: visit.id, tableLabel: visit.table_label, orders: unserved });
      return;
    }
    void closeVisit({ visitId: visit.id, tableLabel: visit.table_label, orders: [] }, false);
  }

  async function closeVisit(request: CloseRequest, cancelOpen: boolean) {
    const result = await act(`visit:${request.visitId}`, () => closeTable({ visitId: request.visitId, cancelOpen }));
    if (!result) return;
    if (result.ok) {
      setCloseRequest(null);
      const cancelled = result.cancelled ?? 0;
      toast.success(
        `Table ${request.tableLabel} closed${cancelled ? `, ${cancelled} order${cancelled === 1 ? "" : "s"} cancelled` : ""}.`,
      );
    } else if (result.code === "open_orders") {
      // Someone added an order (or the screen was behind): confirm with the server's list.
      const byId = new Map(data.orders.map((o) => [o.id, o]));
      const orders = (result.open_orders ?? []).map((o) => {
        const known = byId.get(o.id);
        return known ? openRef(known) : { id: o.id, status: o.status, total: 0, summary: "" };
      });
      setCloseRequest({ ...request, orders });
    } else {
      setCloseRequest(null);
    }
  }

  // Restaurant colour, or the same default as the customer app.
  const color = data.restaurant.primary_color && isHexColor(data.restaurant.primary_color)
    ? data.restaurant.primary_color
    : DEFAULT_BRAND;
  const brandStyle = { "--primary": color, "--primary-foreground": readableForeground(color), "--ring": color } as CSSProperties;

  const panes: { id: Pane; title: string; count: number }[] = [
    { id: "new", title: "New orders", count: pending.length },
    { id: "progress", title: "In progress", count: cooking.length },
    { id: "tables", title: "Open tables", count: tables.length },
  ];

  return (
    <div style={brandStyle} className="flex flex-1 flex-col" data-chimes={shift.chimes}>
      {!shift.started && (
        <StartShift
          restaurantName={data.restaurant.name}
          waiting={pending.length}
          onStart={() => {
            startedRef.current = true;
            void shift.start();
          }}
        />
      )}
      <CounterHeader
        restaurant={data.restaurant}
        staff={staff}
        link={link}
        muted={shift.muted}
        onToggleMute={shift.toggleMute}
        awake={shift.awake}
      />
      <ConnectionBanner link={link} fetchFailed={fetchFailed} />

      {/* Narrow screens: one column at a time. */}
      <nav className="grid grid-cols-3 gap-2 border-b border-(--rail-deep) bg-(--ticket) px-3 py-2 xl:hidden" aria-label="Sections">
        {panes.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setPane(p.id)}
            aria-pressed={pane === p.id}
            className={cn(
              "flex h-12 items-center justify-center gap-2 rounded-lg text-base font-semibold",
              pane === p.id ? "bg-(--ink) text-white" : "text-(--ink-soft) hover:bg-(--rail)",
            )}
          >
            {p.title}
            <CountBadge count={p.count} hot={p.id === "new"} inverted={pane === p.id} />
          </button>
        ))}
      </nav>

      <main className="grid flex-1 gap-5 p-4 sm:p-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.85fr)]">
        <Column title="New orders" count={pending.length} hot active={pane === "new"}>
          {pending.length === 0 ? (
            <EmptyState icon={<Inbox />} title="No new orders">
              New orders appear here with a sound.
            </EmptyState>
          ) : (
            pending.map((order) => (
              <NewOrderTicket
                key={order.id}
                order={order}
                now={now}
                symbol={symbol}
                presets={data.wait_time_presets}
                fresh={freshIds.has(order.id)}
                busy={busy.has(order.id)}
                onAccept={(minutes) =>
                  void act(order.id, () => accept({ orderId: order.id, minutes }), (r) =>
                    patchOrder(order.id, {
                      status: "accepted",
                      ready_at: r.ready_at ?? null,
                      accepted_at: r.ready_at ? new Date(Date.parse(r.ready_at) - minutes * 60_000).toISOString() : null,
                    }),
                  )
                }
                onReject={() =>
                  void act(order.id, () => reject({ orderId: order.id }), done(order.id, { status: "rejected" }))
                }
              />
            ))
          )}
        </Column>

        <Column title="In progress" count={cooking.length} active={pane === "progress"}>
          {cooking.length === 0 ? (
            <EmptyState icon={<ChefHat />} title="Nothing cooking">
              Accepted orders count down here until they are served.
            </EmptyState>
          ) : (
            cooking.map((order) => (
              <ProgressTicket
                key={order.id}
                order={order}
                now={now}
                symbol={symbol}
                busy={busy.has(order.id)}
                onServe={() =>
                  void act(order.id, () => serve({ orderId: order.id }), done(order.id, { status: "served" }))
                }
                onBump={() =>
                  order.ready_at &&
                  void act(order.id, () => bump({ orderId: order.id, readyAt: order.ready_at }), (r) =>
                    patchOrder(order.id, { ready_at: r.ready_at ?? order.ready_at }),
                  )
                }
                onCancel={() =>
                  void act(
                    order.id,
                    () => cancel({ orderId: order.id, expected: "accepted" }),
                    done(order.id, { status: "cancelled", cancelled_by: "staff" }),
                  )
                }
              />
            ))
          )}
        </Column>

        <Column title="Open tables" count={tables.length} active={pane === "tables"}>
          {tables.length === 0 ? (
            <EmptyState icon={<Armchair />} title="No open tables">
              A table opens with its first order and closes here after payment.
            </EmptyState>
          ) : (
            tables.map((visit) => (
              <TableCard
                key={visit.id}
                visit={visit}
                symbol={symbol}
                busy={busy.has(`visit:${visit.id}`)}
                onClose={() => requestClose(visit)}
              />
            ))
          )}
        </Column>
      </main>

      <CloseTableDialog
        request={closeRequest}
        symbol={symbol}
        busy={closeRequest ? busy.has(`visit:${closeRequest.visitId}`) : false}
        onConfirm={(request) => void closeVisit(request, true)}
        onDismiss={() => setCloseRequest(null)}
      />
      {!shift.started ? null : <span className="sr-only" aria-live="polite">{pending.length} new orders</span>}
    </div>
  );
}

function Column({
  title,
  count,
  hot = false,
  active,
  children,
}: {
  title: string;
  count: number;
  hot?: boolean;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <section className={cn("min-w-0 flex-col gap-4", active ? "flex" : "hidden xl:flex")} aria-label={title}>
      <h2 className="hidden items-center gap-3 xl:flex">
        {hot && count > 0 && <BellRing className="size-6 text-primary" aria-hidden />}
        <span className="text-2xl font-bold">{title}</span>
        <CountBadge count={count} hot={hot} />
      </h2>
      {children}
    </section>
  );
}

function CountBadge({ count, hot = false, inverted = false }: { count: number; hot?: boolean; inverted?: boolean }) {
  return (
    <span
      className={cn(
        "font-counter-tight inline-flex h-7 min-w-7 items-center justify-center rounded-full px-2 text-lg font-bold",
        hot && count > 0
          ? "bg-primary text-primary-foreground"
          : inverted
            ? "bg-white/20 text-white"
            : "bg-(--rail-deep) text-(--ink)",
      )}
    >
      {count}
    </span>
  );
}
