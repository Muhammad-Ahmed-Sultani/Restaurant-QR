"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { CustomerOrder, OrdersResponse } from "@/lib/customer/types";

const POLL_MS = 5_000;

// Live orders for the table (SRS C-07, section 4): polling every 5 s as the
// baseline, plus an immediate refetch on the Realtime "refresh" broadcast and
// when the page becomes visible again. `now` is the server-corrected clock,
// ticking every second, used for the derived status and countdown.
export function useOrders(token: string) {
  const [data, setData] = useState<OrdersResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  const offset = useRef(0);
  const sequence = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++sequence.current;
    try {
      const response = await fetch(`/api/t/${token}/orders`, { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const body = (await response.json()) as OrdersResponse;
      if (mine !== sequence.current) return; // a newer request already answered
      // Offset computed once per fetch, so a wrong phone clock does not matter.
      offset.current = Date.parse(body.server_now) - Date.now();
      setData(body);
      setNow(Date.now() + offset.current);
      setFailed(false);
    } catch {
      if (mine === sequence.current) setFailed(true);
    }
  }, [token]);

  // Show a just-placed order straight away, before the next fetch lands.
  const addOrder = useCallback((order: CustomerOrder) => {
    setData((current) => {
      if (!current || current.orders.some((o) => o.id === order.id)) return current;
      return { ...current, orders: [order, ...current.orders], bill_total: current.bill_total + order.total };
    });
  }, []);

  // First load, polling and visibility.
  useEffect(() => {
    const first = window.setTimeout(() => void refresh(), 0);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
    };
  }, [refresh]);

  // One-second tick for countdowns.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now() + offset.current), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  // Realtime broadcast "refresh" on table:{token}. Payload-free; we refetch.
  useEffect(() => {
    let supabase: ReturnType<typeof createClient>;
    try {
      supabase = createClient();
    } catch {
      return; // No Realtime config: polling still works.
    }
    const channel = supabase
      .channel(`table:${token}`)
      .on("broadcast", { event: "refresh" }, () => void refresh())
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [token, refresh]);

  return { data, failed, now, refresh, addOrder };
}
