"use client";

import { useCallback, useEffect, useRef } from "react";
import { PRINT_CHANNEL, type PrintMessage } from "@/lib/counter/print-channel";
import type { PrintableBill } from "@/lib/counter/types";

const READY_TIMEOUT_MS = 8_000;

type Job = {
  bill: PrintableBill | null;
  logo: { src: string } | null;
  ready: boolean;
  timer: number;
};

// Opens the print window for one bill and talks to it (src/lib/counter/print-channel.ts).
// `open()` must run inside the tap, before any await, or the browser blocks
// the window. The bill follows with `deliver()` once the server answered.
//   onDone(job, bill)  the print dialog closed (or the window was closed)
//   onBlocked(job)     the window never opened (pop-ups blocked)
export function useBillPrinter({
  onDone,
  onBlocked,
}: {
  onDone: (job: string, bill: PrintableBill | null) => void;
  onBlocked: (job: string) => void;
}) {
  const jobs = useRef(new Map<string, Job>());
  // Cancelled before the window was listening: tell it again when it says ready.
  const cancelled = useRef(new Set<string>());
  const channel = useRef<BroadcastChannel | null>(null);
  const handlers = useRef({ onDone, onBlocked });
  useEffect(() => {
    handlers.current = { onDone, onBlocked };
  }, [onDone, onBlocked]);

  const send = useCallback((message: PrintMessage) => channel.current?.postMessage(message), []);

  const sendBill = useCallback(
    (id: string, job: Job) => {
      if (job.ready && job.bill) send({ type: "bill", job: id, bill: job.bill, logo: job.logo });
    },
    [send],
  );

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const bc = new BroadcastChannel(PRINT_CHANNEL);
    channel.current = bc;
    bc.onmessage = (event: MessageEvent<PrintMessage>) => {
      if (event.data.type === "ready" && cancelled.current.delete(event.data.job)) {
        bc.postMessage({ type: "cancel", job: event.data.job } satisfies PrintMessage);
        return;
      }
      const job = jobs.current.get(event.data.job);
      if (!job) return;
      if (event.data.type === "ready") {
        job.ready = true;
        window.clearTimeout(job.timer);
        sendBill(event.data.job, job);
      } else if (event.data.type === "done") {
        jobs.current.delete(event.data.job);
        handlers.current.onDone(event.data.job, job.bill);
      }
    };
    const pending = jobs.current;
    return () => {
      bc.close();
      channel.current = null;
      for (const job of pending.values()) window.clearTimeout(job.timer);
    };
  }, [sendBill]);

  /** Opens the print window now (inside the tap). Returns the job id. */
  const open = useCallback((): string => {
    const id = crypto.randomUUID();
    const timer = window.setTimeout(() => {
      const job = jobs.current.get(id);
      if (!job || job.ready) return;
      jobs.current.delete(id);
      handlers.current.onBlocked(id);
    }, READY_TIMEOUT_MS);
    jobs.current.set(id, { bill: null, logo: null, ready: false, timer });
    // noopener: the window runs on its own, so its print dialog never pauses
    // the counter (alarms, countdowns, live updates keep going).
    window.open(`/counter/print#${id}`, "_blank", "noopener,popup,width=440,height=760");
    return id;
  }, []);

  const deliver = useCallback(
    (id: string, bill: PrintableBill, logo: { src: string } | null) => {
      const job = jobs.current.get(id);
      if (!job) return;
      job.bill = bill;
      job.logo = logo;
      sendBill(id, job);
    },
    [sendBill],
  );

  const cancel = useCallback(
    (id: string) => {
      const job = jobs.current.get(id);
      if (!job) return;
      window.clearTimeout(job.timer);
      jobs.current.delete(id);
      if (!job.ready) cancelled.current.add(id);
      send({ type: "cancel", job: id });
    },
    [send],
  );

  return { open, deliver, cancel };
}
