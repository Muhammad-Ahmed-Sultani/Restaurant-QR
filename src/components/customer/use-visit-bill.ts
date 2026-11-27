"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BillRef, OrdersResponse, VisitBillResponse } from "@/lib/customer/types";

// The digital bill on the table's ordering page (SRS C-13).
//   * While the table is open, the orders feed says which visit this is and,
//     once the counter printed it, its bill. The phone remembers both in
//     localStorage (per table QR), so it is part of that visit.
//   * After the table closes (also while the phone was asleep), the feed
//     shows no visit; the phone then asks for the bill of the visit it
//     remembers. A new group's phone remembers nothing, so it never sees a
//     previous group's bill; and the server only answers for a visit of this
//     table.
//   * `fresh` is true when a print is newer than what this phone has shown:
//     the page opens the bill by itself once, and again after a reprint.
// Remembered for 12 hours, or until the phone takes part in a newer visit.

const KEEP_MS = 12 * 60 * 60 * 1000;
type Memory = { visitId: string; bill: BillRef | null; shown: string | null; at: number };

const key = (token: string) => `diner-visit-bill:${token}`;

function read(token: string): Memory | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(key(token)) ?? "null") as Memory | null;
    if (!value || typeof value.visitId !== "string" || Date.now() - value.at > KEEP_MS) return null;
    return value;
  } catch {
    return null;
  }
}

function write(token: string, memory: Memory | null) {
  try {
    if (memory) window.localStorage.setItem(key(token), JSON.stringify(memory));
    else window.localStorage.removeItem(key(token));
  } catch {
    // Private mode or full storage: the bill still shows while the table is open.
  }
}

// What the phone should remember now, from the orders feed and storage. Pure.
function nextMemory(orders: OrdersResponse, stored: Memory | null): Memory | null {
  if (!orders.visit_id) return stored; // no open visit: keep the one that ended
  const same = stored?.visitId === orders.visit_id;
  return {
    visitId: orders.visit_id,
    bill: orders.bill,
    shown: same ? (stored?.shown ?? null) : null,
    at: same && stored ? stored.at : Date.parse(orders.server_now),
  };
}

const sameMemory = (a: Memory | null, b: Memory | null) =>
  a?.visitId === b?.visitId && a?.bill?.token === b?.bill?.token && a?.bill?.printed_at === b?.bill?.printed_at && a?.shown === b?.shown;

export function useVisitBill(token: string, orders: OrdersResponse | null) {
  // Bumped after storage is written outside the orders feed (fetch, shown).
  const [version, setVersion] = useState(0);
  const asked = useRef(new Set<string>());

  // Orders are only known in the browser (fetched after load), so reading
  // localStorage here never differs between server and client render.
  const memory = useMemo(
    () => (orders ? nextMemory(orders, read(token)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- version: storage changed
    [orders, token, version],
  );

  // Keep storage in step with the feed.
  useEffect(() => {
    if (memory && !sameMemory(memory, read(token))) write(token, memory);
  }, [memory, token]);

  // No open visit: the remembered one has ended. Ask once per page load for
  // its bill (it may have been printed or the table closed while this phone slept).
  useEffect(() => {
    if (!orders || orders.visit_id || !memory || asked.current.has(memory.visitId)) return;
    const visitId = memory.visitId;
    asked.current.add(visitId);
    fetch(`/api/t/${token}/bill?visit=${encodeURIComponent(visitId)}`, { cache: "no-store" })
      .then((response) => (response.ok ? (response.json() as Promise<VisitBillResponse>) : null))
      .then((body) => {
        const latest = read(token);
        if (!body || !latest || latest.visitId !== visitId) return;
        if (body.bill?.printed_at !== latest.bill?.printed_at || body.bill?.token !== latest.bill?.token) {
          write(token, { ...latest, bill: body.bill });
          setVersion((n) => n + 1);
        }
      })
      .catch(() => {
        asked.current.delete(visitId); // try again on the next refresh
      });
  }, [orders, memory, token]);

  const bill = memory?.bill ?? null;
  const markShown = useCallback(() => {
    const latest = read(token);
    if (latest?.bill && latest.shown !== latest.bill.printed_at) {
      write(token, { ...latest, shown: latest.bill.printed_at });
      setVersion((n) => n + 1);
    }
  }, [token]);

  return {
    bill,
    /** The table this bill belongs to has closed (the phone kept it). */
    ended: bill !== null && orders !== null && orders.visit_id !== memory?.visitId,
    /** Printed (or printed again) since this phone last showed it. */
    fresh: bill !== null && memory?.shown !== bill.printed_at,
    markShown,
  };
}
