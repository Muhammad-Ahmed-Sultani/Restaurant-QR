"use client";

import { Check, X } from "lucide-react";
import { useEffect } from "react";
import { cn } from "cn";
import { FOCUS_RING } from "./bits";

export const NOTICE_MS = 5_000;

// A prominent confirmation at the top of the screen ("A waiter is on the way").
// It leaves by itself after about five seconds, or on tap, so nothing stays on
// top of the menu or the orders.
export function Notice({
  title,
  detail,
  onDone,
}: {
  title: string;
  detail?: string;
  onDone: () => void;
}) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [onDone]);

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] mx-auto max-w-md px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <div
        role="status"
        aria-live="polite"
        className="animate-in fade-in slide-in-from-top-4 pointer-events-auto relative overflow-hidden rounded-3xl bg-(--diner-card) shadow-[0_18px_48px_-16px_rgb(0_0_0/0.45)] ring-1 ring-black/[0.06] duration-300"
      >
        <div className="flex items-center gap-4 py-4 pr-2 pl-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-(--brand) text-(--brand-fg)">
            <Check className="size-6" strokeWidth={2.75} aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-display text-[1.1875rem] leading-snug font-semibold">{title}</p>
            {detail && <p className="mt-0.5 text-[0.9375rem] text-(--diner-muted)">{detail}</p>}
          </div>
          <button
            type="button"
            onClick={onDone}
            aria-label="Dismiss"
            className={cn("grid size-11 shrink-0 place-items-center rounded-full text-(--diner-muted)", FOCUS_RING)}
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <div className="h-1 bg-(--brand-soft)" aria-hidden>
          <div className="diner-drain h-full bg-(--brand-ink)" style={{ ["--drain" as string]: `${NOTICE_MS}ms` }} />
        </div>
      </div>
    </div>
  );
}
