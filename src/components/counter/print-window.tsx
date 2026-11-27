"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { PRINT_CHANNEL, type PrintMessage } from "@/lib/counter/print-channel";
import type { PrintableBill } from "@/lib/counter/types";
import { Receipt } from "./receipt";

const PX_TO_MM = 25.4 / 96;

// Waits for the logo so it is on paper, without waiting forever.
function imagesReady(root: HTMLElement): Promise<void> {
  const pending = [...root.querySelectorAll("img")].filter((img) => !img.complete);
  return Promise.race([
    Promise.all(
      pending.map(
        (img) =>
          new Promise((resolve) => {
            img.addEventListener("load", resolve, { once: true });
            img.addEventListener("error", resolve, { once: true });
          }),
      ),
    ).then(() => {}),
    new Promise<void>((resolve) => window.setTimeout(resolve, 2_000)),
  ]);
}

// The print window: one bill, one copy. The page is exactly 80 mm wide and
// exactly as tall as the receipt (set just before printing), with no margins,
// so the browser prints no headers or footers, cuts nothing off and adds no
// blank page. When the print dialog closes (printed or cancelled) or the
// window is closed, the counter is told, then the window closes itself.
export function PrintWindow() {
  const [bill, setBill] = useState<{ bill: PrintableBill; logo: { src: string } | null } | null>(null);
  const [message, setMessage] = useState("Getting the bill…");
  const receiptRef = useRef<HTMLDivElement>(null);
  const done = useRef<() => void>(() => {});

  useEffect(() => {
    const job = window.location.hash.slice(1);
    if (!job || typeof BroadcastChannel === "undefined") {
      const timer = window.setTimeout(() => setMessage("Open bills from the counter."), 0);
      return () => window.clearTimeout(timer);
    }
    const channel = new BroadcastChannel(PRINT_CHANNEL);
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      channel.postMessage({ type: "done", job } satisfies PrintMessage);
      window.setTimeout(() => window.close(), 50);
    };
    done.current = finish;
    channel.onmessage = (event: MessageEvent<PrintMessage>) => {
      const data = event.data;
      if (data.job !== job) return;
      if (data.type === "bill") setBill({ bill: data.bill, logo: data.logo });
      if (data.type === "cancel") {
        finished = true;
        window.close();
      }
    };
    channel.postMessage({ type: "ready", job } satisfies PrintMessage);
    const slow = window.setTimeout(() => setMessage("The counter did not answer. Close this window and tap Print bill again."), 12_000);
    window.addEventListener("pagehide", finish);
    window.addEventListener("afterprint", finish);
    return () => {
      window.clearTimeout(slow);
      window.removeEventListener("pagehide", finish);
      window.removeEventListener("afterprint", finish);
      channel.close();
    };
  }, []);

  useEffect(() => {
    const root = receiptRef.current;
    if (!bill || !root) return;
    let cancelled = false;
    (async () => {
      await document.fonts?.ready;
      await imagesReady(root);
      if (cancelled) return;
      const height = Math.ceil(root.getBoundingClientRect().height * PX_TO_MM) + 2;
      const style = document.createElement("style");
      style.textContent = `@page { size: 80mm ${height}mm; margin: 0; }`;
      document.head.appendChild(style);
      window.requestAnimationFrame(() => {
        if (cancelled) return;
        window.print();
        done.current(); // print() returns once the dialog closed (afterprint may also fire)
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [bill]);

  return (
    <div className="print-window flex min-h-dvh flex-col items-center gap-4 bg-(--board) px-4 py-6">
      {bill ? (
        <>
          <p className="print-hide text-[15px] text-(--ink-soft)">Printing bill B-{bill.bill.ref_no}…</p>
          <div ref={receiptRef} className="print-paper bg-white shadow-[0_6px_24px_rgb(0_0_0/0.18)]">
            <Receipt bill={bill.bill} logo={bill.logo} />
          </div>
        </>
      ) : (
        <p className="print-hide mt-24 flex items-center gap-2 text-lg text-(--ink-soft)">
          <LoaderCircle className="size-5 animate-spin" aria-hidden />
          {message}
        </p>
      )}
    </div>
  );
}
