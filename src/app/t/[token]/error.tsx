"use client";

import { RefreshCw } from "lucide-react";

// Shown when the menu cannot be loaded (for example the database is asleep).
export default function CustomerError({ retry }: { error: Error; retry: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-8 py-16 text-center">
      <h1 className="font-display text-2xl font-semibold tracking-tight">Can&apos;t load the menu</h1>
      <p className="mt-2 text-(--diner-muted)">Check your connection, then try again.</p>
      <button
        type="button"
        onClick={() => retry()}
        className="mt-6 flex h-12 items-center gap-2 rounded-full bg-[#1f6f54] px-6 font-semibold text-white"
      >
        <RefreshCw className="size-4" aria-hidden />
        Try again
      </button>
    </main>
  );
}
