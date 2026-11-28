"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import type { OrdersResponse, VisitEndResponse } from "@/lib/customer/types";
import {
  addressFor,
  applyEnd,
  applyFeed,
  billToOpen,
  closeBill,
  dinerScreen,
  parseMemory,
  rememberOrder,
  startPage,
  urlState,
  type DinerScreen,
  type VisitMemory,
} from "@/lib/diner-visit";

// The phone's part in the table's visit (SRS 8.1, C-13, C-14). The rules are
// in src/lib/diner-visit.ts (pure, tested); this hook feeds them:
//   * on page load: what this phone remembered (localStorage per table QR)
//     and the address (a new scan has no ?visit=, see diner-visit.ts);
//   * every orders feed (polling, Realtime, waking up): it notices when the
//     phone's visit is no longer the open one and asks the server how it ended;
//   * the address is kept in step (?visit=on / ?visit=done) with
//     history.replaceState, so a refresh, Back or a tab restored after sleep
//     keeps the thank-you, while a new scan of the QR starts afresh.
// The memory lives here for the page's lifetime and is mirrored to
// localStorage, so it also works where storage is blocked (some in-app
// browsers): closing the bill always closes it.

const storageKey = (token: string) => `diner-visit:${token}`;
const OLD_KEY = (token: string) => `diner-visit-bill:${token}`; // before 0.6

type Store = {
  memory: VisitMemory;
  /** First feed after a new scan still has to confirm the remembered visit. */
  scan: boolean;
  /** The cart should be emptied (a visit ended). */
  clearCart: boolean;
  listeners: Set<() => void>;
};
const stores = new Map<string, Store>();

function load(token: string): VisitMemory | null {
  try {
    window.localStorage.removeItem(OLD_KEY(token));
    return parseMemory(JSON.parse(window.localStorage.getItem(storageKey(token)) ?? "null"));
  } catch {
    return null;
  }
}

function save(token: string, memory: VisitMemory) {
  try {
    window.localStorage.setItem(storageKey(token), JSON.stringify(memory));
  } catch {
    // Storage blocked or full: the page still works from memory.
  }
}

function storeFor(token: string): Store {
  let store = stores.get(token);
  if (!store) {
    const start = startPage(load(token), urlState(window.location.search), Date.now());
    store = { memory: start.memory, scan: start.scan, clearCart: start.clearCart, listeners: new Set() };
    stores.set(token, store);
    save(token, store.memory);
  }
  return store;
}

function commit(token: string, memory: VisitMemory, clearCart = false) {
  const store = storeFor(token);
  if (memory === store.memory && !clearCart) return;
  store.memory = memory;
  store.clearCart ||= clearCart;
  save(token, memory);
  for (const listener of store.listeners) listener();
}

// Keeps ?visit= in the address in step with the screen, without a navigation.
function syncAddress(screen: DinerScreen) {
  const url = new URL(window.location.href);
  const want = addressFor(screen);
  if (url.searchParams.get("visit") === want) return;
  url.searchParams.set("visit", want);
  window.history.replaceState(window.history.state, "", url);
}

export function useDinerVisit({
  token,
  feed,
  initialScreen,
  onClearCart,
}: {
  token: string;
  feed: OrdersResponse | null;
  /** From the server: the address said this tab's visit ended. */
  initialScreen: DinerScreen;
  onClearCart: () => void;
}) {
  const memory = useSyncExternalStore(
    useCallback(
      (listener: () => void) => {
        const store = storeFor(token);
        store.listeners.add(listener);
        return () => store.listeners.delete(listener);
      },
      [token],
    ),
    () => storeFor(token).memory,
    () => null, // server and hydration: the screen comes from the address
  );
  const asked = useRef(new Set<string>());

  const clearCart = useRef(onClearCart);
  useEffect(() => {
    clearCart.current = onClearCart;
  }, [onClearCart]);

  // A visit ended: the next scan starts with an empty cart.
  useEffect(() => {
    const store = storeFor(token);
    if (!store.clearCart) return;
    store.clearCart = false;
    clearCart.current();
  }, [memory, token]);

  const screen: DinerScreen = memory ? dinerScreen(memory) : initialScreen;

  // The address follows the screen, also after Back/Forward between entries of this page.
  useEffect(() => {
    if (!memory) return;
    syncAddress(screen);
    const onPop = () => syncAddress(dinerScreen(storeFor(token).memory));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [memory, screen, token]);

  // Ask the server how the phone's visit ended. Once per visit while the
  // answer is pending; a failed or "still open" answer is asked again on the
  // next feed (5 s polling, Realtime, or the page becoming visible).
  const askEnd = useCallback(
    async (visitId: string) => {
      if (asked.current.has(visitId)) return;
      asked.current.add(visitId);
      try {
        const response = await fetch(`/api/t/${token}/bill?visit=${encodeURIComponent(visitId)}`, { cache: "no-store" });
        if (!response.ok) throw new Error(String(response.status));
        const body = (await response.json()) as VisitEndResponse;
        const end = body.found ? { closed: body.closed, bill: body.bill, served: body.served } : null;
        const step = applyEnd(storeFor(token).memory, visitId, end, Date.now());
        commit(token, step.memory, step.clearCart);
        if (end && !end.closed) asked.current.delete(visitId);
      } catch {
        asked.current.delete(visitId);
      }
    },
    [token],
  );

  // Every orders feed.
  useEffect(() => {
    if (!feed || !memory) return;
    const store = storeFor(token);
    const step = applyFeed(
      store.memory,
      { visitId: feed.visit_id, bill: feed.bill, orderIds: feed.orders.map((o) => o.id) },
      Date.now(),
      store.scan,
    );
    store.scan = false;
    commit(token, step.memory, step.clearCart);
    if (step.check) void askEnd(step.check);
  }, [feed, memory, token, askEnd]);

  const onBillClosed = useCallback(() => commit(token, closeBill(storeFor(token).memory, Date.now())), [token]);
  const onOrderPlaced = useCallback(
    (orderId: string) => commit(token, rememberOrder(storeFor(token).memory, orderId, Date.now())),
    [token],
  );

  const ended = memory?.ended ?? null;
  return {
    screen,
    /** The printed bill to show: the open visit's, or the ended visit's. */
    bill: ended ? ended.bill : (memory?.bill ?? null),
    /** A bill printed while the table is open that this phone has not shown yet. */
    billToOpen: memory ? billToOpen(memory) : null,
    /** The phone's visit left the feed and the server has not answered yet. */
    checking: !!memory && !ended && memory.visitId !== null && feed !== null && feed.visit_id !== memory.visitId,
    onBillClosed,
    onOrderPlaced,
  };
}
