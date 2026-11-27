"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { CounterOrder, CounterState } from "@/lib/counter/types";
import { useWorkerInterval } from "./use-worker-interval";

const POLL_MS = 10_000;
const MAX_RETRY_MS = 15_000;

export type Connection = "connecting" | "live" | "reconnecting";
type Listener = (previous: CounterState, next: CounterState) => void;

// Live counter data (K-09, K-10).
//   * Supabase Realtime postgres_changes on orders, visits, messages and
//     service requests of this restaurant, through the staff browser session (RLS applies). An event is
//     only a signal: the full state (items included) is refetched.
//   * Polling every 10 s as a fallback, plus a refetch on reconnect, when the
//     browser comes back online and when the page becomes visible.
//   * `now` is the server-corrected clock (ticks every second) for countdowns.
//   * Clock, polling and the Realtime heartbeat run on Web Worker timers, so
//     they keep time in a background tab or a minimised window (the late
//     alarm depends on the clock).
//   * A 401 from the state route means the session expired: go to /login.
export function useCounterState(initial: CounterState, onChange: Listener) {
  const [data, setData] = useState(initial);
  const [now, setNow] = useState(() => Date.parse(initial.server_now));
  const [connection, setConnection] = useState<Connection>("connecting");
  const [online, setOnline] = useState(true);
  const [fetchFailed, setFetchFailed] = useState(false);
  const router = useRouter();
  const toLogin = useCallback(() => router.replace("/login"), [router]);

  const current = useRef(initial);
  const offset = useRef<number | null>(null);
  const sequence = useRef(0);
  const listener = useRef(onChange);
  useEffect(() => {
    listener.current = onChange;
  }, [onChange]);

  const apply = useCallback((next: CounterState) => {
    const previous = current.current;
    current.current = next;
    setData(next);
    listener.current(previous, next);
  }, []);

  const refresh = useCallback(async () => {
    const mine = ++sequence.current;
    try {
      const response = await fetch("/api/counter/state", { cache: "no-store" });
      if (response.status === 401) {
        toLogin();
        return;
      }
      if (!response.ok) throw new Error(String(response.status));
      const body = (await response.json()) as CounterState;
      if (mine !== sequence.current) return; // a newer request already answered
      offset.current = Date.parse(body.server_now) - Date.now();
      setNow(Date.now() + offset.current);
      setFetchFailed(false);
      apply(body);
    } catch {
      if (mine === sequence.current) setFetchFailed(true);
    }
  }, [apply, toLogin]);

  // Local change right after a successful action (for example the new ready_at
  // after +5), so a second tap uses fresh values before the refetch lands.
  const patchOrder = useCallback(
    (id: string, patch: Partial<CounterOrder>) => {
      const state = current.current;
      apply({ ...state, orders: state.orders.map((o) => (o.id === id ? { ...o, ...patch } : o)) });
    },
    [apply],
  );

  // Any other local change (for example messages marked read), same rules.
  const patchState = useCallback((update: (state: CounterState) => CounterState) => apply(update(current.current)), [apply]);

  // Clock tick. Until the first fetch, the server time from the page render is used.
  useEffect(() => {
    if (offset.current === null) offset.current = Date.parse(initial.server_now) - Date.now();
  }, [initial.server_now]);
  useWorkerInterval(() => setNow(Date.now() + (offset.current ?? 0)), 1_000);
  useWorkerInterval(() => void refresh(), POLL_MS);

  // Polling, visibility and online/offline.
  useEffect(() => {
    const first = window.setTimeout(() => {
      setOnline(navigator.onLine);
      void refresh();
    }, 0);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const onOnline = () => {
      setOnline(true);
      void refresh();
    };
    const onOffline = () => setOnline(false);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.clearTimeout(first);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [refresh]);

  // Realtime subscription with automatic resubscribe (backoff up to 15 s).
  const restaurantId = initial.restaurant.id;
  useEffect(() => {
    let supabase: ReturnType<typeof createClient>;
    try {
      supabase = createClient({ realtimeWorker: true });
    } catch {
      return; // No Realtime config: polling still works.
    }
    let disposed = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let retryTimer: number | null = null;
    let debounce: number | null = null;
    let attempt = 0;

    // Bursts of events (an order and its visit) become one refetch.
    const signal = () => {
      if (debounce !== null) return;
      debounce = window.setTimeout(() => {
        debounce = null;
        void refresh();
      }, 150);
    };

    const retry = () => {
      if (disposed || retryTimer !== null) return;
      const dead = channel;
      channel = null;
      if (dead) void supabase.removeChannel(dead);
      const delay = Math.min(MAX_RETRY_MS, 1_000 * 2 ** attempt);
      attempt++;
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        void subscribe();
      }, delay);
    };

    const subscribe = async () => {
      // Hand the staff session token to Realtime BEFORE joining. Otherwise the
      // channel can join while the browser client is still reading the session
      // from cookies; Realtime then checks RLS as anon and silently delivers
      // nothing (while still reporting SUBSCRIBED).
      try {
        await supabase.realtime.setAuth();
      } catch {
        // No session token: the join below fails and the retry handles it.
      }
      if (disposed) return;
      const filter = `restaurant_id=eq.${restaurantId}`;
      const mine = supabase
        .channel(`counter:${restaurantId}:${Date.now()}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter }, signal)
        .on("postgres_changes", { event: "*", schema: "public", table: "visits", filter }, signal)
        .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter }, signal)
        .on("postgres_changes", { event: "*", schema: "public", table: "service_requests", filter }, signal);
      channel = mine;
      mine.subscribe((status) => {
        if (disposed || channel !== mine) return;
        if (status === "SUBSCRIBED") {
          attempt = 0;
          setConnection("live");
          void refresh(); // catch up on anything missed while disconnected
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setConnection("reconnecting");
          retry();
        }
      });
    };

    // Back online: do not wait for the backoff timer.
    const onOnline = () => {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
        attempt = 0;
        void subscribe();
      }
    };

    // Session gone (expired refresh token, logout in another tab).
    const { data: auth } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") toLogin();
    });

    void subscribe();
    window.addEventListener("online", onOnline);
    return () => {
      disposed = true;
      window.removeEventListener("online", onOnline);
      auth.subscription.unsubscribe();
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      if (debounce !== null) window.clearTimeout(debounce);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [restaurantId, refresh, toLogin]);

  return { data, now, connection, online, fetchFailed, refresh, patchOrder, patchState, toLogin };
}
