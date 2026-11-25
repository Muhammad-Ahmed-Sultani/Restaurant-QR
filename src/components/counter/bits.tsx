import type { ReactNode } from "react";
import { MessageSquareText } from "lucide-react";
import type { CounterOrderItem } from "@/lib/counter/types";
import { cn } from "@/lib/utils";

// Small building blocks shared by the counter tickets and table cards.

export type StubTone = "new" | "progress" | "late";

// The tear-off stub on the left of a ticket: the table label, as big as fits.
export function TicketStub({ label, tone }: { label: string; tone: StubTone }) {
  const size = label.length <= 3 ? "text-5xl" : label.length <= 5 ? "text-4xl" : "text-2xl";
  return (
    <div
      className={cn(
        "flex w-[92px] shrink-0 flex-col items-center justify-center gap-1 border-r-2 border-dashed px-2 py-4 text-center",
        tone === "new" && "border-(--ticket)/50 bg-primary text-primary-foreground",
        tone === "progress" && "border-(--ticket)/30 bg-(--ink) text-white",
        tone === "late" && "border-(--ticket)/40 bg-(--late) text-white",
      )}
    >
      <span className="text-sm font-medium opacity-85">Table</span>
      <span className={cn("font-counter-tight font-bold leading-[0.9] break-all", size)}>{label}</span>
    </div>
  );
}

export function ItemList({ items, className }: { items: CounterOrderItem[]; className?: string }) {
  return (
    <ul className={cn("space-y-1 text-lg leading-snug", className)}>
      {items.map((item) => (
        <li key={item.id} className="flex gap-2">
          <span className="font-counter-tight w-9 shrink-0 text-right text-xl font-bold">{item.quantity}×</span>
          <span className="min-w-0 break-words">{item.name}</span>
        </li>
      ))}
    </ul>
  );
}

// The customer's special request, highlighted like a marker on paper.
export function OrderNote({ note }: { note: string }) {
  return (
    <p className="flex gap-2 rounded-lg bg-(--note) px-3 py-2 text-base font-semibold leading-snug text-(--note-ink)">
      <MessageSquareText className="mt-0.5 size-5 shrink-0" aria-hidden />
      <span className="min-w-0 break-words">
        <span className="sr-only">Note: </span>
        {note}
      </span>
    </p>
  );
}

export function Ticket({ children, className, ...props }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLElement>) {
  return (
    <article
      className={cn(
        "flex overflow-hidden rounded-xl bg-(--ticket) shadow-[0_1px_0_var(--rail-deep),0_6px_18px_-10px_rgb(26_34_48/0.35)]",
        className,
      )}
      {...props}
    >
      {children}
    </article>
  );
}

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-(--rail-deep) px-6 py-12 text-center text-(--ink-soft)">
      <div className="text-(--ink-soft)/70 [&_svg]:size-10">{icon}</div>
      <p className="text-xl font-semibold text-(--ink)">{title}</p>
      <p className="max-w-[30ch] text-base">{children}</p>
    </div>
  );
}

// Local time of day ("20:45"). The server and browser may be in different time
// zones, so the rendered text is allowed to differ on hydration.
export function ClockTime({ iso }: { iso: string }) {
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
    </time>
  );
}
