import { QrCode } from "lucide-react";

// Server-safe states for the customer page: loading skeleton and invalid QR.

function Bar({ className }: { className: string }) {
  return <div className={`animate-pulse rounded-md bg-black/[0.07] ${className}`} />;
}

export function MenuSkeleton() {
  return (
    <div className="mx-auto w-full max-w-md" aria-busy="true" aria-label="Loading the menu">
      <div className="flex items-center gap-3 px-4 pt-6 pb-4">
        <Bar className="size-12 rounded-xl" />
        <div className="space-y-2">
          <Bar className="h-5 w-40" />
          <Bar className="h-4 w-16" />
        </div>
      </div>
      <div className="flex gap-2 px-4 py-2">
        {["w-24", "w-20", "w-20"].map((w, i) => (
          <Bar key={i} className={`h-11 rounded-full ${w}`} />
        ))}
      </div>
      <div className="px-4 pt-5">
        <Bar className="h-6 w-28" />
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex gap-4 border-b border-(--diner-rule) py-5">
            <div className="flex-1 space-y-2.5">
              <Bar className="h-5 w-3/4" />
              <Bar className="h-3.5 w-full" />
              <Bar className="h-3.5 w-2/3" />
              <Bar className="mt-3 h-5 w-16" />
            </div>
            <Bar className="size-28 rounded-2xl" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function InvalidQr() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-8 py-16 text-center">
      <div className="grid size-16 place-items-center rounded-2xl bg-white text-(--diner-muted) shadow-sm ring-1 ring-(--diner-rule)">
        <QrCode className="size-8" aria-hidden />
      </div>
      <h1 className="font-display mt-6 text-2xl font-semibold tracking-tight">This QR code isn&apos;t valid.</h1>
      <p className="mt-2 text-base text-(--diner-muted)">Please ask the staff.</p>
    </main>
  );
}
