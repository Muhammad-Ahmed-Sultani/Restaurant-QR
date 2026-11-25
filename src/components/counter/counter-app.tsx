"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { Armchair, BellRing, ChefHat, Inbox, MessagesSquare } from "lucide-react";
import { toast } from "sonner";
import { accept, bump, cancel, closeTable, readThread, reject, reply, seenRequest, serve } from "@/app/counter/actions";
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
import type { CounterOrder, CounterRequest, CounterResult, CounterState, OpenOrderRef } from "@/lib/counter/types";
import { chatThreads, detectNew, sortRequests } from "@/lib/service-board";
import type { StaffRole } from "@/lib/staff-roles";
import { cn } from "@/lib/utils";
import { EmptyState } from "./bits";
import { ChatInbox } from "./chat-inbox";
import { CloseTableDialog, type CloseRequest } from "./close-table-dialog";
import { ConnectionBanner, CounterHeader, linkState } from "./header";
import { RequestsStrip } from "./requests-strip";
import { StartShift } from "./start-shift";
import { TableCard } from "./table-card";
import { NewOrderTicket, ProgressTicket } from "./tickets";
import { useCounterState } from "./use-counter-state";
import { useShift } from "./use-shift";

// Narrow screens show one area at a time; "side" is the third column, which
// shows either the open tables or the chat inbox (on wide screens too).
type Pane = "new" | "progress" | "side";
type Side = "tables" | "chat";
const OFFLINE_ERROR = "Could not reach the server. Check the connection and try again.";
const WIDE = "(min-width: 80rem)"; // Tailwind xl: three columns side by side

const summary = (o: CounterOrder) => o.items.map((i) => `${i.quantity}× ${i.name}`).join(", ");
const openRef = (o: CounterOrder): OpenOrderRef => ({ id: o.id, status: o.status, total: o.total, summary: summary(o) });

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

function usePageVisible(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      document.addEventListener("visibilitychange", onChange);
      return () => document.removeEventListener("visibilitychange", onChange);
    },
    () => document.visibilityState === "visible",
    () => true,
  );
}

export function CounterApp({ initial, staff }: { initial: CounterState; staff: { name: string; role: StaffRole } }) {
  const shift = useShift();
  const [freshIds, setFreshIds] = useState<ReadonlySet<string>>(new Set());
  const [freshRequests, setFreshRequests] = useState<ReadonlySet<string>>(new Set());
  // Every order id known so far. Orders already there when the page loads, or
  // that arrive before "Start shift", never ring. Same for requests and
  // customer messages (their own sound).
  const seen = useRef<Set<string>>(new Set(initial.orders.map((o) => o.id)));
  const seenService = useRef<Set<string>>(
    new Set([...initial.requests.map((r) => r.id), ...initial.messages.map((m) => m.id)]),
  );
  const startedRef = useRef(false);
  const { chime, ping } = shift;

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

      // K-07, K-08: one service sound per new request and per new customer message.
      const requests = detectNew(seenService.current, next.requests);
      const messages = detectNew(requests.seen, next.messages, (m) => m.sender === "customer");
      seenService.current = messages.seen;
      const count = requests.fresh.length + messages.fresh.length;
      if (count > 0 && startedRef.current) {
        ping(count);
        if (requests.fresh.length > 0) setFreshRequests(new Set(requests.fresh));
      }
    },
    [chime, ping],
  );

  const { data, now, connection, online, fetchFailed, refresh, patchOrder, patchState, toLogin } = useCounterState(
    initial,
    onChange,
  );
  const [pane, setPane] = useState<Pane>("new");
  const [side, setSide] = useState<Side>("tables");
  const [selectedVisit, setSelectedVisit] = useState<string | null>(null);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [closeRequest, setCloseRequest] = useState<CloseRequest | null>(null);
  const wide = useMediaQuery(WIDE);
  const pageVisible = usePageVisible();

  const symbol = data.restaurant.currency_symbol;
  const chatOn = data.features.chat;
  const sideView: Side = chatOn ? side : "tables";
  const pending = useMemo(() => newOrders(data.orders), [data.orders]);
  const cooking = useMemo(() => inProgress(data.orders, now), [data.orders, now]);
  const tables = useMemo(() => visitSummaries(data.visits, data.orders), [data.visits, data.orders]);
  const totals = useMemo(() => new Map(tables.map((t) => [t.id, t.total])), [tables]);
  const requests = useMemo(() => sortRequests(data.requests), [data.requests]);
  const threads = useMemo(() => chatThreads(data.visits, data.messages), [data.visits, data.messages]);
  const unreadByVisit = useMemo(() => new Map(threads.map((t) => [t.visit_id, t.unread])), [threads]);
  const unreadTotal = threads.reduce((n, t) => n + t.unread, 0);
  const selected = threads.find((t) => t.visit_id === selectedVisit) ?? null;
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
      setCloseRequest({ visitId: visit.id, tableLabel: visit.table_label, orders: unserved, changed: false });
      return;
    }
    void closeVisit({ visitId: visit.id, tableLabel: visit.table_label, orders: [], changed: false });
  }

  // SRS 8: only the orders listed in the dialog (the ones the staff member
  // confirmed) are cancelled. If the server has others (an order arrived while
  // the dialog was open), it refuses and the dialog shows the new list.
  async function closeVisit(request: CloseRequest) {
    const cancelOrderIds = request.orders.map((o) => o.id);
    const result = await act(`visit:${request.visitId}`, () => closeTable({ visitId: request.visitId, cancelOrderIds }));
    if (!result) return;
    if (result.ok) {
      setCloseRequest(null);
      const cancelled = result.cancelled ?? 0;
      toast.success(
        `Table ${request.tableLabel} closed${cancelled ? `, ${cancelled} order${cancelled === 1 ? "" : "s"} cancelled` : ""}.`,
      );
    } else if (result.code === "open_orders" && result.open_orders?.length) {
      setCloseRequest({ ...request, orders: result.open_orders, changed: request.orders.length > 0 });
    } else {
      setCloseRequest(null);
    }
  }

  function openChat(visitId: string | null) {
    setSelectedVisit(visitId);
    setSide("chat");
    setPane("side");
  }

  async function sendReply(visitId: string, body: string): Promise<boolean> {
    const result = await act(`reply:${visitId}`, () => reply({ visitId, body }));
    return result?.ok === true;
  }

  // K-08: a thread counts as read only while it is really on screen: chat
  // column showing, this thread open, tab visible, shift started.
  const chatOnScreen = chatOn && sideView === "chat" && (wide || pane === "side") && pageVisible && shift.started;
  const reading = useRef<string | null>(null);
  const readVisit = chatOnScreen && selected && selected.unread > 0 ? selected.visit_id : null;
  useEffect(() => {
    if (!readVisit || reading.current === readVisit) return;
    reading.current = readVisit;
    const at = new Date().toISOString();
    patchState((state) => ({
      ...state,
      messages: state.messages.map((m) =>
        m.visit_id === readVisit && m.sender === "customer" && !m.read_by_staff_at ? { ...m, read_by_staff_at: at } : m,
      ),
    }));
    readThread({ visitId: readVisit })
      .then((result) => {
        if (!result.ok && result.code === "session") toLogin();
      })
      .catch(() => {})
      .finally(() => {
        reading.current = null;
      });
  }, [readVisit, patchState, toLogin]);

  function markSeen(request: CounterRequest) {
    void act(`request:${request.id}`, () => seenRequest({ requestId: request.id }), () =>
      patchState((state) => ({ ...state, requests: state.requests.filter((r) => r.id !== request.id) })),
    );
  }

  // Restaurant colour, or the same default as the customer app.
  const color = data.restaurant.primary_color && isHexColor(data.restaurant.primary_color)
    ? data.restaurant.primary_color
    : DEFAULT_BRAND;
  const brandStyle = { "--primary": color, "--primary-foreground": readableForeground(color), "--ring": color } as CSSProperties;

  const tabs: { id: string; title: string; count: number; hot?: boolean; active: boolean; onClick: () => void }[] = [
    { id: "new", title: "New orders", count: pending.length, hot: true, active: pane === "new", onClick: () => setPane("new") },
    { id: "progress", title: "In progress", count: cooking.length, active: pane === "progress", onClick: () => setPane("progress") },
    {
      id: "tables",
      title: "Tables",
      count: tables.length,
      active: pane === "side" && sideView === "tables",
      onClick: () => {
        setPane("side");
        setSide("tables");
      },
    },
    ...(chatOn
      ? [
          {
            id: "chat",
            title: "Chat",
            count: unreadTotal,
            hot: true,
            active: pane === "side" && sideView === "chat",
            onClick: () => openChat(selectedVisit),
          },
        ]
      : []),
  ];

  return (
    <div style={brandStyle} className="flex flex-1 flex-col" data-chimes={shift.chimes} data-pings={shift.pings}>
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
      {/* Header, connection banner and requests stay on screen while the columns scroll. */}
      <div className="sticky top-0 z-30">
        <CounterHeader
          restaurant={data.restaurant}
          staff={staff}
          link={link}
          muted={shift.muted}
          onToggleMute={shift.toggleMute}
          awake={shift.awake}
        />
        <ConnectionBanner link={link} fetchFailed={fetchFailed} />
        <RequestsStrip
          requests={requests}
          now={now}
          totals={totals}
          symbol={symbol}
          busy={busy}
          fresh={freshRequests}
          onSeen={markSeen}
        />
      </div>

      {/* Narrow screens: one column at a time. */}
      <nav
        className={cn(
          "grid gap-2 border-b border-(--rail-deep) bg-(--ticket) px-3 py-2 xl:hidden",
          tabs.length === 4 ? "grid-cols-4" : "grid-cols-3",
        )}
        aria-label="Sections"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={t.onClick}
            aria-pressed={t.active}
            className={cn(
              "flex h-12 items-center justify-center gap-2 rounded-lg text-base font-semibold",
              t.active ? "bg-(--ink) text-white" : "text-(--ink-soft) hover:bg-(--rail)",
            )}
          >
            {t.title}
            <CountBadge count={t.count} hot={t.hot} inverted={t.active} />
          </button>
        ))}
      </nav>

      <main className="grid flex-1 items-start gap-5 p-4 sm:p-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.85fr)]">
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

        <section
          className={cn("min-w-0 flex-col gap-4", pane === "side" ? "flex" : "hidden xl:flex")}
          aria-label={sideView === "chat" ? "Chat" : "Open tables"}
        >
          {chatOn ? (
            <div className="hidden grid-cols-2 gap-1 rounded-xl bg-(--rail-deep)/70 p-1 xl:grid" role="tablist" aria-label="Tables or chat">
              <SideTab active={sideView === "tables"} onClick={() => setSide("tables")} icon={<Armchair />}>
                Open tables
                <CountBadge count={tables.length} inverted={sideView === "tables"} />
              </SideTab>
              <SideTab active={sideView === "chat"} onClick={() => setSide("chat")} icon={<MessagesSquare />}>
                Chat
                <CountBadge count={unreadTotal} hot inverted={sideView === "chat"} />
              </SideTab>
            </div>
          ) : (
            <h2 className="hidden items-center gap-3 xl:flex">
              <span className="text-2xl font-bold">Open tables</span>
              <CountBadge count={tables.length} />
            </h2>
          )}

          {sideView === "chat" ? (
            <ChatInbox
              threads={threads}
              selected={selected}
              now={now}
              sending={selected ? busy.has(`reply:${selected.visit_id}`) : false}
              onSelect={(visitId) => setSelectedVisit(visitId)}
              onBack={() => setSelectedVisit(null)}
              onReply={sendReply}
            />
          ) : tables.length === 0 ? (
            <EmptyState icon={<Armchair />} title="No open tables">
              A table opens with its first order, message or request and closes here after payment.
            </EmptyState>
          ) : (
            tables.map((visit) => (
              <TableCard
                key={visit.id}
                visit={visit}
                symbol={symbol}
                busy={busy.has(`visit:${visit.id}`)}
                unread={chatOn ? (unreadByVisit.get(visit.id) ?? 0) : 0}
                onClose={() => requestClose(visit)}
                onOpenChat={() => openChat(visit.id)}
              />
            ))
          )}
        </section>
      </main>

      <CloseTableDialog
        request={closeRequest}
        symbol={symbol}
        busy={closeRequest ? busy.has(`visit:${closeRequest.visitId}`) : false}
        onConfirm={(request) => void closeVisit(request)}
        onDismiss={() => setCloseRequest(null)}
      />
      {!shift.started ? null : (
        <span className="sr-only" aria-live="polite">
          {pending.length} new orders, {requests.length} requests, {unreadTotal} unread messages
        </span>
      )}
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

function SideTab({ active, onClick, icon, children }: { active: boolean; onClick: () => void; icon: ReactNode; children: ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "flex h-11 items-center justify-center gap-2 rounded-lg text-lg font-bold outline-none focus-visible:ring-3 focus-visible:ring-primary [&_svg]:size-5",
        active ? "bg-(--ink) text-white shadow-sm" : "text-(--ink-soft) hover:bg-(--ticket)/60",
      )}
    >
      {icon}
      {children}
    </button>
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
