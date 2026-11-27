import { QrCode } from "lucide-react";

// Server-safe states for the customer page: loading skeleton and invalid QR.
// Both render before a restaurant is known, so they use the neutral defaults.

function Bar({ className }: { className: string }) {
  return <div className={`animate-pulse rounded-lg bg-black/[0.06] ${className}`} />;
}

export function MenuSkeleton() {
  return (
    <div className="mx-auto w-full max-w-md" aria-busy="true" aria-label="Loading the menu">
      <div className="flex items-center gap-3.5 px-5 pt-6 pb-4">
        <Bar className="size-14 rounded-2xl" />
        <div className="space-y-2.5">
          <Bar className="h-6 w-44" />
          <Bar className="h-4 w-20" />
        </div>
      </div>
      <div className="px-4 pt-2 pb-2">
        <Bar className="h-12 rounded-full" />
      </div>
      <div className="flex gap-6 border-b border-(--diner-rule) px-6 py-3.5">
        {["w-16", "w-14", "w-20"].map((w, i) => (
          <Bar key={i} className={`h-5 ${w}`} />
        ))}
      </div>
      <div className="px-4 pt-8">
        <Bar className="h-7 w-32" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex gap-4 border-b border-(--diner-rule) pt-5 pb-8">
            <div className="flex-1 space-y-2.5">
              <Bar className="h-5 w-3/4" />
              <Bar className="h-4 w-full" />
              <Bar className="h-4 w-2/3" />
              <Bar className="mt-4 h-5 w-16" />
            </div>
            <Bar className="size-[7.5rem] rounded-[1.25rem]" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function InvalidQr() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-8 py-16 text-center">
      <div className="grid size-20 place-items-center rounded-full bg-(--diner-card) text-(--diner-ink) shadow-[0_8px_24px_-12px_rgb(0_0_0/0.3)] ring-1 ring-black/[0.05]">
        <QrCode className="size-9" aria-hidden />
      </div>
      <h1 className="font-display mt-7 text-[1.75rem] leading-tight font-semibold tracking-tight text-balance">
        This QR code isn&apos;t valid.
      </h1>
      <p className="mt-2 text-[1.0625rem] text-(--diner-muted)">Please ask the staff.</p>
    </main>
  );
}
