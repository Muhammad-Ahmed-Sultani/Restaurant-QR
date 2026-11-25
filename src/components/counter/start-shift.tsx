"use client";

import { BellRing } from "lucide-react";

// K-02: covers the dashboard until the first tap. The tap is what lets the
// browser play sound, and it asks to keep the screen awake.
export function StartShift({
  restaurantName,
  waiting,
  onStart,
}: {
  restaurantName: string;
  waiting: number;
  onStart: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="start-shift-title"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-8 bg-(--ink) px-6 text-white"
    >
      <p className="text-xl text-white/70">{restaurantName}</p>
      <button
        type="button"
        autoFocus
        onClick={onStart}
        className="group flex w-full max-w-2xl flex-col items-center gap-4 rounded-3xl bg-primary px-8 py-14 text-primary-foreground shadow-2xl outline-none transition-transform focus-visible:ring-8 focus-visible:ring-white/40 active:scale-[0.98]"
      >
        <BellRing className="size-14" aria-hidden />
        <span id="start-shift-title" className="font-counter-tight text-6xl font-bold sm:text-7xl">
          Start shift
        </span>
      </button>
      <p className="max-w-md text-center text-lg text-white/75">
        Turns on the new-order sound and keeps this screen awake.
        {waiting > 0 && (
          <>
            <br />
            <span className="font-semibold text-white">
              {waiting} new order{waiting === 1 ? " is" : "s are"} already waiting.
            </span>
          </>
        )}
      </p>
    </div>
  );
}
