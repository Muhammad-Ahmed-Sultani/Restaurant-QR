"use client";

import { RefreshCw, WifiOff } from "lucide-react";

// Shown when the counter cannot load (for example the database is asleep or
// the connection dropped while the page was opening).
export default function CounterError({ retry }: { error: Error; retry: () => void }) {
  return (
    <main className="flex min-h-dvh flex-1 flex-col items-center justify-center gap-5 px-8 text-center">
      <div className="grid size-20 place-items-center rounded-full bg-(--surface) text-(--ink-soft)">
        <WifiOff className="size-9" aria-hidden />
      </div>
      <div className="space-y-2">
        <h1 className="text-[1.75rem] leading-tight font-bold">The counter could not load</h1>
        <p className="max-w-md text-[17px] text-(--ink-soft)">
          Orders are safe; they were not lost. Check the internet connection, then try again.
        </p>
      </div>
      <button
        type="button"
        onClick={() => retry()}
        className="flex h-14 cursor-pointer items-center gap-2 rounded-2xl bg-(--ink) px-7 text-lg font-semibold text-white outline-none focus-visible:ring-3 focus-visible:ring-(--new)/45"
      >
        <RefreshCw className="size-5" aria-hidden />
        Try again
      </button>
    </main>
  );
}
