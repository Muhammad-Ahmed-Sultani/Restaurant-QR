"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { BellRing, ChefHat, Inbox, MessagesSquare, Armchair } from "lucide-react";
import { toast } from "sonner";
import { accept, addTime, cancel, closeTable, readThread, reject, reply, seenRequest, serve } from "@/app/counter/actions";
import type { BrandView } from "@/brands/types";
import { activeAlarms, alarmCauses, waitingSummary, type AlarmKind } from "@/lib/alarms";
import { detectCustomerCancels, inProgress, isOverdue, newOrders, visitSummaries, type VisitSummary } from "@/lib/counter-board";
import type { CounterOrder, CounterRequest, CounterResult, CounterState, OpenOrderRef } from "@/lib/counter/types";
import { chatThreads, detectNew, sortRequests, type RequestType } from "@/lib/service-board";
import type { StaffRole } from "@/lib/staff-roles";
import { cn } from "@/lib/utils";
import { useBillFlow } from "./bill-flow";
import { EmptyState } from "./bits";
import { ChatInbox } from "./chat-inbox";
import { CloseTableDialog, type CloseRequest } from "./dialogs";
import { AlertBars, CounterHeader, linkState, type Attention } from "./header";
import { RequestRow, TableRow } from "./service";
import { StartShift } from "./start-shift";
import { CookingCard, NewOrderCard } from "./tickets";
import { useAlarmSound } from "./use-alarm-sound";
import { useCounterState } from "./use-counter-state";
import { useShift } from "./use-shift";
import { usePointerFreeze, useStableList } from "./use-stable-list";

// Narrow screens (tablet) show one area at a time.
type Pane = "new" | "cooking" | "requests" | "tables" | "chat";
type Side = "tables" | "chat";
const OFFLINE_ERROR = "Could not reach the server. Check the connection and try again.";
const WIDE = "(min-width: 80rem)"; // Tailwind xl: all areas side by side

const summary = (o: CounterOrder) => o.items.map((i) => `${i.quantity}× ${i.name}`).join(", ");
const openRef = (o: CounterOrder): OpenOrderRef => ({ id: o.id, status: o.status, total: o.total, summary: summary(o) });
const clock = (iso: string | undefined | null) =>
  iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => true,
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

// What a placeholder says when an item left its list while staff were using
// it and this screen did not do it (another screen, the customer).
function goneText(order: CounterOrder | undefined): string {
  if (!order) return "Handled";
  if (order.status === "accepted") return "Accepted";
  if (order.status === "served") return "Served";
  if (order.status === "rejected") return "Rejected";
  if (order.status === "cancelled") return order.cancelled_by === "customer" ? "Cancelled by the table" : "Cancelled";
  return "Handled";
}

export function CounterApp({
  initial,
  staff,
  brand,
}: {
  initial: CounterState;
  staff: { name: string; role: StaffRole };
  /** Logo and colours from the restaurant's brand folder (src/brands). */
  brand: BrandView;
}) {
  const shift = useShift();
  // Actions waiting for the server, by key (order id, request id, "visit:<id>",
  // "reply:<visit id>") with the text their button shows. An order or request
  // in here does not ring: the alarm stops at the tap.
  const [pending, setPending] = useState<ReadonlyMap<string, string>>(() => new Map());
  const pendingKeys = useRef(new Set<string>());
  // What this screen did to items that then left their list ("Served").
  const [done, setDone] = useState<ReadonlyMap<string, string>>(() => new Map());
  // Customer messages already known: only genuinely new ones make the chat sound.
  const seenMessages = useRef(new Set(initial.messages.map((m) => m.id)));
  const chatSound = useRef<() => void>(() => {});

  const onChange = useCallback((previous: CounterState, next: CounterState) => {
    for (const order of detectCustomerCancels(previous.orders, next.orders)) {
      toast.info(`Table ${order.table_label} cancelled their new order.`, { duration: 8_000 });
    }
    const messages = detectNew(seenMessages.current, next.messages, (m) => m.sender === "customer");
    seenMessages.current = messages.seen;
    if (messages.fresh.length > 0) chatSound.current();
  }, []);

  const { data, now, connection, online, fetchFailed, refresh, patchOrder, patchState, toLogin } = useCounterState(
    initial,
    onChange,
  );

  // Alarms follow the state (src/lib/alarms.ts).
  // While a table is being closed, its orders and requests stop ringing too.
  const handling = useMemo(() => {
    const ids = new Set(pending.keys());
    const closing = new Set([...pending.keys()].filter((k) => k.startsWith("visit:")).map((k) => k.slice(6)));
    if (closing.size > 0) {
      for (const o of data.orders) if (closing.has(o.visit_id)) ids.add(o.id);
      for (const r of data.requests) if (closing.has(r.visit_id)) ids.add(r.id);
    }
    return ids;
  }, [pending, data.orders, data.requests]);
  const causes = useMemo(() => alarmCauses(data, now, handling), [data, now, handling]);
  const activeKey = (["new", "late", "service"] as const).filter((k) => causes[k].length > 0).join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a new Set only when the active kinds change
  const active = useMemo(() => activeAlarms(causes), [activeKey]);
  const sound = useAlarmSound(active, shift.muted);
  useEffect(() => {
    chatSound.current = sound.queueChat;
  }, [sound.queueChat]);
  const ringing = useMemo(() => new Set<string>([...causes.new, ...causes.late, ...causes.service]), [causes]);
  const waiting = waitingSummary(causes);

  const [pane, setPane] = useState<Pane>("new");
  const [side, setSide] = useState<Side>("tables");
  const [selectedVisit, setSelectedVisit] = useState<string | null>(null);
  const [closeRequest, setCloseRequest] = useState<CloseRequest | null>(null);
  const wide = useMediaQuery(WIDE);
  const pageVisible = usePageVisible();

  const symbol = data.restaurant.currency_symbol;
  const chatOn = data.features.chat;
  const requestsOn = data.features.waiter || data.features.bill;
  const sideView: Side = chatOn ? side : "tables";
  const fresh = useMemo(() => newOrders(data.orders), [data.orders]);
  const cooking = useMemo(() => inProgress(data.orders, now), [data.orders, now]);
  const tables = useMemo(() => visitSummaries(data.visits, data.orders), [data.visits, data.orders]);
  const totals = useMemo(() => new Map(tables.map((t) => [t.id, t.total])), [tables]);
  const requests = useMemo(() => sortRequests(data.requests), [data.requests]);
  const requestTypes = useMemo(() => {
    const byVisit = new Map<string, RequestType[]>();
    for (const r of data.requests) byVisit.set(r.visit_id, [...(byVisit.get(r.visit_id) ?? []), r.type]);
    return byVisit;
  }, [data.requests]);
  const threads = useMemo(() => chatThreads(data.visits, data.messages), [data.visits, data.messages]);
  const unreadByVisit = useMemo(() => new Map(threads.map((t) => [t.visit_id, t.unread])), [threads]);
  const unreadTotal = threads.reduce((n, t) => n + t.unread, 0);
  const selected = threads.find((t) => t.visit_id === selectedVisit) ?? null;
  const link = linkState(online, connection, fetchFailed);
  const ordersById = useMemo(() => new Map(data.orders.map((o) => [o.id, o])), [data.orders]);

  // K-11 / K-12: print bill, close after printing, find bill.
  const removeRequest = useCallback(
    (requestId: string) => patchState((state) => ({ ...state, requests: state.requests.filter((r) => r.id !== requestId) })),
    [patchState],
  );
  const bills = useBillFlow({
    data,
    tables,
    logo: brand.logo ? { src: brand.logo.src } : null,
    refresh,
    removeRequest,
    toLogin,
  });

  // Lists stay still under the pointer (src/lib/stable-order.ts).
  const freezeNew = usePointerFreeze();
  const freezeCooking = usePointerFreeze();
  const freezeSide = usePointerFreeze();
  const newList = useStableList(fresh, freezeNew.frozen);
  const cookingList = useStableList(cooking, freezeCooking.frozen);
  const requestList = useStableList(requests, freezeSide.frozen);
  const tableList = useStableList(tables, freezeSide.frozen);

  // Installable app (phase 6): the manifest link, with the restaurant's brand
  // slug and name in the URL (browsers fetch manifests without cookies).
  // Added to <head> here because browsers only read it there.
  const manifestUrl = `/api/counter/manifest?${new URLSearchParams({ brand: data.restaurant.slug, name: data.restaurant.name })}`;
  useEffect(() => {
    const link = document.createElement("link");
    link.rel = "manifest";
    link.href = manifestUrl;
    document.head.appendChild(link);
    return () => link.remove();
  }, [manifestUrl]);

  // Background tab / installed app: the count of what is ringing in the title and on the app icon.
  const ringingCount = causes.new.length + causes.late.length + causes.service.length;
  useEffect(() => {
    document.title = ringingCount > 0 ? `(${ringingCount}) Counter · ${data.restaurant.name}` : `Counter · ${data.restaurant.name}`;
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (ringingCount > 0) void nav.setAppBadge?.(ringingCount).catch(() => {});
    else void nav.clearAppBadge?.().catch(() => {});
  }, [ringingCount, data.restaurant.name]);

  // Runs one counter action. The button shows the action at once (and its
  // alarm stops), one action at a time per order/table, friendly errors (the
  // alarm comes back if it failed), and always a refetch afterwards so every
  // screen converges on the truth.
  async function act(
    key: string,
    label: string,
    call: () => Promise<CounterResult>,
    onOk?: (r: CounterResult & { ok: true }) => string | void,
  ): Promise<CounterResult | null> {
    if (pendingKeys.current.has(key)) return null;
    pendingKeys.current.add(key);
    setPending((p) => new Map(p).set(key, label));
    let result: CounterResult;
    try {
      result = await call();
    } catch {
      result = { ok: false, code: "error", error: OFFLINE_ERROR };
    }
    if (result.ok) {
      const text = onOk?.(result);
      if (text) setDone((d) => new Map(d).set(key, text));
    } else if (result.code === "session") toLogin();
    else if (result.code !== "open_orders") toast.error(result.error);
    pendingKeys.current.delete(key);
    setPending((p) => {
      const next = new Map(p);
      next.delete(key);
      return next;
    });
    void refresh();
    return result;
  }

  const acceptOrder = (order: CounterOrder, minutes: number) =>
    void act(order.id, "Accepting", () => accept({ orderId: order.id, minutes }), (r) => {
      patchOrder(order.id, {
        status: "accepted",
        ready_at: r.ready_at ?? null,
        accepted_at: r.ready_at ? new Date(Date.parse(r.ready_at) - minutes * 60_000).toISOString() : null,
      });
      return `Accepted, ready ${clock(r.ready_at)}`;
    });
  const rejectOrder = (order: CounterOrder) =>
    void act(order.id, "Rejecting", () => reject({ orderId: order.id }), () => {
      patchOrder(order.id, { status: "rejected" });
      return "Rejected";
    });
  const serveOrder = (order: CounterOrder) =>
    void act(order.id, "Serving", () => serve({ orderId: order.id }), () => {
      patchOrder(order.id, { status: "served", served_at: new Date(now).toISOString() });
      return "Served";
    });
  const cancelOrder = (order: CounterOrder) =>
    void act(order.id, "Cancelling", () => cancel({ orderId: order.id, expected: "accepted" }), () => {
      patchOrder(order.id, { status: "cancelled", cancelled_by: "staff" });
      return "Cancelled";
    });
  const addOrderTime = (order: CounterOrder, minutes: number) =>
    order.ready_at &&
    void act(order.id, `Adding ${minutes} min`, () => addTime({ orderId: order.id, minutes, readyAt: order.ready_at! }), (r) => {
      patchOrder(order.id, { ready_at: r.ready_at ?? order.ready_at });
    });
  const markSeen = (request: CounterRequest) =>
    void act(request.id, "Seen", () => seenRequest({ requestId: request.id }), () => {
      patchState((state) => ({ ...state, requests: state.requests.filter((r) => r.id !== request.id) }));
      return "Seen";
    });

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
    const result = await act(`visit:${request.visitId}`, "Closing", () => closeTable({ visitId: request.visitId, cancelOrderIds }), () => "Closed");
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
    setPane("chat");
  }

  async function sendReply(visitId: string, body: string): Promise<boolean> {
    const result = await act(`reply:${visitId}`, "Sending", () => reply({ visitId, body }));
    return result?.ok === true;
  }

  // K-08: a thread counts as read only while it is really on screen: chat
  // showing, this thread open, tab visible, shift started.
  const chatOnScreen = chatOn && sideView === "chat" && (wide || pane === "chat") && pageVisible && shift.started;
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

  function startShift() {
    sound.unlock(); // inside the tap: the browser now allows sound
    shift.start();
  }

  function soundOn() {
    sound.unlock();
    shift.setSound(true);
  }

  // Header counts jump to their list (and to the first ringing card).
  function jump(what: Attention) {
    if (what === "chat") {
      openChat(threads.find((t) => t.unread > 0)?.visit_id ?? null);
      return;
    }
    const target: Record<Exclude<Attention, "chat">, { pane: Pane; column: string; card: string }> = {
      new: { pane: "new", column: "col-new", card: "[data-alarm]" },
      late: { pane: "cooking", column: "col-cooking", card: "[data-late]" },
      service: { pane: "requests", column: "col-requests", card: "[data-alarm]" },
    };
    const t = target[what];
    setPane(t.pane);
    window.requestAnimationFrame(() => {
      const column = document.getElementById(t.column);
      const card = column?.querySelector(t.card);
      if (card) card.scrollIntoView({ block: "nearest", behavior: "smooth" });
      else column?.querySelector("[data-scroll]")?.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  // Brand colour for identity only (header line, Start shift); states use fixed colours.
  const brandStyle = brand.staffVars as CSSProperties;
  const counts: Record<Attention, number> = {
    new: fresh.length,
    late: cooking.filter((o) => isOverdue(o, now)).length,
    service: requests.length,
    chat: unreadTotal,
  };
  const ringingKinds = new Set<Attention>((["new", "late", "service"] as AlarmKind[]).filter((k) => active.has(k)));

  const tabs: { id: Pane; title: string; count: number; tone?: string }[] = [
    { id: "new", title: "New", count: fresh.length, tone: fresh.length ? "bg-(--new) text-white" : undefined },
    {
      id: "cooking",
      title: "In progress",
      count: cooking.length,
      tone: counts.late ? "bg-(--late) text-white" : undefined,
    },
    ...(requestsOn
      ? [{ id: "requests" as const, title: "Requests", count: requests.length, tone: requests.length ? "bg-(--service) text-(--service-ink)" : undefined }]
      : []),
    { id: "tables", title: "Tables", count: tables.length },
    ...(chatOn ? [{ id: "chat" as const, title: "Chat", count: unreadTotal, tone: unreadTotal ? "bg-(--ink) text-white" : undefined }] : []),
  ];

  return (
    <div style={brandStyle} className="flex h-dvh flex-col overflow-hidden" data-sound={sound.current ?? undefined}>
      {!shift.started && <StartShift restaurantName={data.restaurant.name} logo={brand.logo} causes={causes} onStart={startShift} />}
      <CounterHeader
        restaurant={data.restaurant}
        logo={brand.logo}
        staff={staff}
        link={link}
        counts={chatOn ? counts : { ...counts, chat: 0 }}
        ringing={ringingKinds}
        onJump={jump}
        soundOn={!shift.muted}
        audio={sound.status}
        onToggleSound={() => (shift.muted ? soundOn() : shift.setSound(false))}
        awake={shift.awake}
        onFindBill={bills.openFind}
      />
      <AlertBars
        started={shift.started}
        soundOn={!shift.muted}
        audio={sound.status}
        waiting={waiting}
        link={link}
        fetchFailed={fetchFailed}
        onSoundOn={soundOn}
      />

      {/* Tablet: one area at a time. */}
      <nav className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-(--line) bg-(--surface) px-3 py-2 xl:hidden" aria-label="Areas">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              if (t.id === "chat") return openChat(selectedVisit);
              setPane(t.id);
              if (t.id === "tables") setSide("tables");
            }}
            aria-pressed={pane === t.id}
            className={cn(
              "flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-3 text-[15px] font-semibold whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-(--new)/45",
              pane === t.id ? "bg-(--board) text-(--ink) ring-2 ring-(--ink)" : "text-(--ink-soft) hover:bg-(--board)",
            )}
          >
            {t.title}
            <span className={cn("font-counter-tight grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-base font-bold", t.tone ?? "bg-(--board) text-(--ink-soft)")}>
              {t.count}
            </span>
          </button>
        ))}
      </nav>

      <main className="grid min-h-0 flex-1 gap-4 p-3 sm:px-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(340px,0.82fr)] min-[112.5rem]:grid-cols-[minmax(0,0.8fr)_minmax(0,1.6fr)_minmax(420px,0.75fr)]">
        <Column
          id="col-new"
          title="New orders"
          count={fresh.length}
          countTone={fresh.length ? "bg-(--new) text-white" : undefined}
          active={pane === "new"}
          freeze={freezeNew.bind}
        >
          {newList.length === 0 ? (
            <EmptyState icon={<Inbox />} title="No new orders">
              New orders appear here and ring until they are accepted.
            </EmptyState>
          ) : (
            newList.map(({ id, item: order, gone }) => (
              <NewOrderCard
                key={id}
                order={order}
                now={now}
                symbol={symbol}
                presets={data.wait_time_presets}
                pending={pending.get(id) ?? null}
                alarm={ringing.has(id)}
                done={gone ? (done.get(id) ?? goneText(ordersById.get(id))) : null}
                onAccept={(minutes) => acceptOrder(order, minutes)}
                onReject={() => rejectOrder(order)}
              />
            ))
          )}
        </Column>

        <Column
          id="col-cooking"
          title="In progress"
          count={cooking.length}
          note={counts.late > 0 ? `${counts.late} late` : undefined}
          active={pane === "cooking"}
          freeze={freezeCooking.bind}
          listClassName="min-[112.5rem]:grid min-[112.5rem]:auto-rows-max min-[112.5rem]:grid-cols-2 min-[112.5rem]:content-start"
        >
          {cookingList.length === 0 ? (
            <EmptyState icon={<ChefHat />} title="Nothing cooking">
              Accepted orders count down here until they are served.
            </EmptyState>
          ) : (
            cookingList.map(({ id, item: order, gone }) => (
              <CookingCard
                key={id}
                order={order}
                now={now}
                symbol={symbol}
                pending={pending.get(id) ?? null}
                alarm={ringing.has(id)}
                done={gone ? (done.get(id) ?? goneText(ordersById.get(id))) : null}
                onServe={() => serveOrder(order)}
                onAddTime={(minutes) => addOrderTime(order, minutes)}
                onCancel={() => cancelOrder(order)}
              />
            ))
          )}
        </Column>

        <div
          className={cn("min-h-0 flex-col gap-4", pane === "requests" || pane === "tables" || pane === "chat" ? "flex" : "hidden xl:flex")}
          {...freezeSide.bind}
        >
          {requestsOn && (
            <Column
              id="col-requests"
              title="Requests"
              count={requests.length}
              countTone={requests.length ? "bg-(--service) text-(--service-ink)" : undefined}
              active={pane === "requests"}
              className="xl:h-[46%] xl:flex-none"
              listClassName="gap-2"
            >
              {requestList.length === 0 ? (
                <p className="flex h-full min-h-20 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-(--line-strong) px-4 text-center text-[15px] text-(--ink-soft)">
                  <BellRing className="size-5 text-(--ink-faint)" aria-hidden />
                  No waiter or bill requests
                </p>
              ) : (
                requestList.map(({ id, item: request, gone }) => (
                  <RequestRow
                    key={id}
                    request={request}
                    now={now}
                    total={request.type === "bill" ? totals.get(request.visit_id) : undefined}
                    symbol={symbol}
                    pending={pending.get(id) ?? null}
                    alarm={ringing.has(id)}
                    done={gone ? (done.get(id) ?? "Seen") : null}
                    onSeen={() => markSeen(request)}
                    printing={bills.printing.has(request.visit_id)}
                    onPrint={request.type === "bill" ? () => bills.printForRequest(request.visit_id, request.id) : undefined}
                  />
                ))
              )}
            </Column>
          )}

          <Column
            id="col-side"
            title={chatOn ? "" : "Open tables"}
            count={chatOn ? undefined : tables.length}
            active={pane === "tables" || pane === "chat"}
            className="flex-1"
            header={
              chatOn ? (
                <div className="grid w-full grid-cols-2 gap-1 rounded-xl bg-(--line)/70 p-1" role="tablist" aria-label="Tables or chat">
                  <SideTab active={sideView === "tables"} onClick={() => {
                      setSide("tables");
                      setPane("tables");
                    }} icon={<Armchair />}>
                    Open tables
                    <Count n={tables.length} inverted={sideView === "tables"} />
                  </SideTab>
                  <SideTab active={sideView === "chat"} onClick={() => openChat(selectedVisit)} icon={<MessagesSquare />}>
                    Chat
                    <Count n={unreadTotal} inverted={sideView === "chat"} hot />
                  </SideTab>
                </div>
              ) : undefined
            }
            fill={sideView === "chat" && selected !== null}
          >
            {sideView === "chat" ? (
              <ChatInbox
                threads={threads}
                selected={selected}
                now={now}
                sending={selected ? pending.has(`reply:${selected.visit_id}`) : false}
                onSelect={(visitId) => setSelectedVisit(visitId)}
                onBack={() => setSelectedVisit(null)}
                onReply={sendReply}
              />
            ) : tableList.length === 0 ? (
              <EmptyState icon={<Armchair />} title="No open tables">
                A table opens with its first order, message or request, and is closed here after payment.
              </EmptyState>
            ) : (
              tableList.map(({ id, item: visit, gone }) => (
                <TableRow
                  key={id}
                  visit={visit}
                  symbol={symbol}
                  requests={requestTypes.get(visit.id) ?? []}
                  unread={chatOn ? (unreadByVisit.get(visit.id) ?? 0) : 0}
                  pending={pending.get(`visit:${id}`) ?? null}
                  done={gone ? (done.get(`visit:${id}`) ?? "Closed") : null}
                  printing={bills.printing.has(visit.id)}
                  onPrint={() => bills.printTable(visit)}
                  onClose={() => requestClose(visit)}
                  onOpenChat={() => openChat(visit.id)}
                />
              ))
            )}
          </Column>
        </div>
      </main>

      {bills.dialogs}
      <CloseTableDialog
        request={closeRequest}
        symbol={symbol}
        busy={closeRequest ? pending.has(`visit:${closeRequest.visitId}`) : false}
        onConfirm={(request) => void closeVisit(request)}
        onDismiss={() => setCloseRequest(null)}
      />
      {shift.started && (
        <span className="sr-only" aria-live="polite">
          {waiting ? `Waiting: ${waiting}.` : "Nothing waiting."} {unreadTotal} unread messages.
        </span>
      )}
    </div>
  );
}

function Column({
  id,
  title,
  count,
  countTone,
  note,
  active,
  freeze,
  className,
  listClassName,
  header,
  fill = false,
  children,
}: {
  id: string;
  title: string;
  count?: number;
  countTone?: string;
  note?: string;
  active: boolean;
  freeze?: ReturnType<typeof usePointerFreeze>["bind"];
  className?: string;
  listClassName?: string;
  header?: ReactNode;
  /** The child fills the area (chat thread) instead of scrolling as a list. */
  fill?: boolean;
  children: ReactNode;
}) {
  return (
    <section id={id} className={cn("min-h-0 min-w-0 flex-col", active ? "flex" : "hidden xl:flex", className)} aria-label={title || undefined} {...freeze}>
      <div className="flex h-12 shrink-0 items-center gap-2.5 px-1 pb-1.5">
        {header ?? (
          <h2 className="flex items-center gap-2.5">
            <span className="text-xl font-bold">{title}</span>
            {count !== undefined && <Count n={count} tone={countTone} />}
            {note && <span className="rounded-full bg-(--late) px-2.5 py-0.5 text-[14px] font-semibold text-white">{note}</span>}
          </h2>
        )}
      </div>
      <div
        data-scroll
        className={cn(
          "counter-scroll min-h-0 flex-1 px-1 pt-1 pb-4",
          fill ? "flex flex-col overflow-hidden" : "counter-fade flex flex-col gap-3 overflow-y-auto [&>*]:shrink-0",
          listClassName,
        )}
      >
        {children}
      </div>
    </section>
  );
}

function Count({ n, tone, inverted = false, hot = false }: { n: number; tone?: string; inverted?: boolean; hot?: boolean }) {
  return (
    <span
      className={cn(
        "font-counter-tight inline-grid h-7 min-w-7 place-items-center rounded-full px-2 text-lg leading-none font-bold",
        tone ?? (hot && n > 0 ? "bg-(--ink) text-white" : inverted ? "bg-white/20 text-white" : "bg-(--line) text-(--ink-soft)"),
        hot && n > 0 && inverted && "bg-white text-(--ink)",
      )}
    >
      {n}
    </span>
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
        "flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg text-[16px] font-semibold outline-none focus-visible:ring-3 focus-visible:ring-(--new)/45 [&_svg]:size-5",
        active ? "bg-(--ink) text-white shadow-sm" : "text-(--ink-soft) hover:bg-(--surface)/70",
      )}
    >
      {icon}
      {children}
    </button>
  );
}
