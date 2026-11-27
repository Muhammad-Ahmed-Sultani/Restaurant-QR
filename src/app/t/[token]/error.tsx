"use client";

import { RefreshCw, WifiOff } from "lucide-react";

// Shown when the menu cannot be loaded (for example the database is asleep).
// The restaurant is not known here, so it uses the neutral default colours.
export default function CustomerError({ retry }: { error: Error; retry: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-8 py-16 text-center">
      <div className="grid size-20 place-items-center rounded-full bg-(--diner-card) text-(--diner-ink) shadow-[0_8px_24px_-12px_rgb(0_0_0/0.3)] ring-1 ring-black/[0.05]">
        <WifiOff className="size-9" aria-hidden />
      </div>
      <h1 className="font-display mt-7 text-[1.75rem] leading-tight font-semibold tracking-tight">Can&apos;t load the menu</h1>
      <p className="mt-2 text-[1.0625rem] text-(--diner-muted)">Check your connection, then try again.</p>
      <button
        type="button"
        onClick={() => retry()}
        className="mt-8 flex h-14 items-center gap-2 rounded-2xl bg-(--brand) px-7 text-[1.0625rem] font-semibold text-(--brand-fg) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--brand-ink)"
      >
        <RefreshCw className="size-5" aria-hidden />
        Try again
      </button>
    </main>
  );
}
