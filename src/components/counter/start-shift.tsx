"use client";

import { BellRing } from "lucide-react";
import { BrandMark } from "@/components/admin/brand-mark";
import type { BrandView } from "@/brands/types";
import type { AlarmCauses } from "@/lib/alarms";
import { cn } from "@/lib/utils";

// K-02: covers the dashboard until the first tap. The tap lets the browser
// play the alarms and keeps the screen awake. It also says what is already
// waiting, which starts ringing the moment the shift starts.
export function StartShift({
  restaurantName,
  logo,
  causes,
  onStart,
}: {
  restaurantName: string;
  logo: BrandView["logo"];
  causes: AlarmCauses;
  onStart: () => void;
}) {
  const waiting = [
    { n: causes.new.length, text: "new", tone: "bg-(--new) text-white" },
    { n: causes.late.length, text: "late", tone: "bg-(--late) text-white" },
    { n: causes.service.length, text: causes.service.length === 1 ? "request" : "requests", tone: "bg-(--service) text-(--service-ink)" },
  ].filter((w) => w.n > 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="start-shift-title"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-9 bg-(--ink) px-6 text-white"
    >
      <div className="flex items-center gap-3.5">
        <BrandMark name={restaurantName} logo={logo} className="size-12 ring-2 ring-white/15" />
        <p className="text-xl font-medium text-white/85">{restaurantName}</p>
      </div>

      <button
        type="button"
        autoFocus
        onClick={onStart}
        className="group flex w-full max-w-xl cursor-pointer flex-col items-center gap-3 rounded-[2rem] bg-primary px-8 py-12 text-primary-foreground shadow-[0_30px_80px_-30px_rgb(0_0_0/0.6)] outline-none transition-transform duration-150 focus-visible:ring-8 focus-visible:ring-white/30 active:scale-[0.98]"
      >
        <BellRing className="size-12" aria-hidden />
        <span id="start-shift-title" className="font-counter-tight text-6xl font-bold sm:text-7xl">
          Start shift
        </span>
      </button>

      <div className="flex max-w-xl flex-col items-center gap-4 text-center">
        {waiting.length > 0 && (
          <p className="flex flex-wrap items-center justify-center gap-2 text-lg font-semibold">
            <span className="text-white/80">Waiting now:</span>
            {waiting.map((w) => (
              <span key={w.text} className={cn("rounded-full px-3 py-1", w.tone)}>
                {w.n} {w.text}
              </span>
            ))}
          </p>
        )}
        <p className="text-[17px] leading-relaxed text-white/70">
          Turns on the alarms and keeps this screen awake. Each alarm repeats until its order or request is handled.
        </p>
      </div>
    </div>
  );
}
