import type { ButtonHTMLAttributes, ReactNode } from "react";
import { LoaderCircle, MessageSquareText } from "lucide-react";
import type { CounterOrderItem } from "@/lib/counter/types";
import { cn } from "@/lib/utils";

// Small building blocks shared by the counter cards, rows and panels.

export type Tone = "new" | "cooking" | "late" | "service" | "quiet";

const TILE: Record<Tone, string> = {
  new: "bg-(--new) text-white",
  cooking: "bg-(--cooking) text-white",
  late: "bg-(--late) text-white",
  service: "bg-(--service) text-(--service-ink)",
  quiet: "bg-(--board) text-(--ink)",
};

// The table label, big, on a tile coloured by state. This is what the eye
// scans for, so it is the largest thing on every card.
export function TableTile({
  label,
  tone,
  compact = false,
  className,
}: {
  label: string;
  tone: Tone;
  /** Request rows: no "Table" word, slightly smaller. */
  compact?: boolean;
  className?: string;
}) {
  const size =
    label.length <= 2 ? "text-[2.5rem]" : label.length <= 3 ? "text-[2.15rem]" : label.length <= 5 ? "text-[1.55rem]" : "text-lg";
  return (
    <div
      className={cn(
        "flex shrink-0 flex-col items-center justify-center px-1 text-center",
        compact ? "w-[64px] py-1.5" : "w-[76px] py-3",
        TILE[tone],
        className,
      )}
    >
      {!compact && <span className="text-[13px] font-medium opacity-80">Table</span>}
      <span className={cn("font-counter-tight leading-[0.95] font-bold [overflow-wrap:anywhere]", size)}>
        {compact && <span className="sr-only">Table </span>}
        {label}
      </span>
    </div>
  );
}

const VARIANT = {
  primary: "bg-(--ink) text-white hover:bg-(--ink)/88 disabled:bg-(--ink)/45",
  outline: "border-2 border-(--line-strong) bg-(--surface) text-(--ink) hover:border-(--ink)/50 hover:bg-(--board)/60",
  ghost: "text-(--ink-soft) hover:bg-(--board) hover:text-(--ink)",
  chip: "border-2 border-(--line-strong) bg-(--surface) text-(--ink) hover:border-(--ink) hover:bg-(--ink) hover:text-white",
} as const;

// One counter button. `pending`: the tap was registered and the server is
// working on it (spinner + label right away, before any answer).
export function CounterButton({
  variant = "primary",
  pending = false,
  pendingLabel,
  className,
  children,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof VARIANT;
  pending?: boolean;
  pendingLabel?: string;
}) {
  return (
    <button
      type="button"
      {...props}
      // Pending stays dark (working, not disabled) but ignores further taps.
      onClick={pending ? undefined : props.onClick}
      disabled={disabled}
      aria-disabled={pending || undefined}
      aria-busy={pending || undefined}
      className={cn(
        "inline-flex h-12 min-w-12 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-[17px] font-semibold whitespace-nowrap transition-[background-color,border-color,color,transform] duration-150 outline-none select-none",
        "focus-visible:ring-3 focus-visible:ring-(--new)/45 active:scale-[0.97] disabled:cursor-default",
        "[&_svg]:pointer-events-none [&_svg]:size-5 [&_svg]:shrink-0",
        VARIANT[variant],
        pending && "cursor-progress",
        className,
      )}
    >
      {pending ? (
        <>
          <LoaderCircle className="animate-spin" aria-hidden />
          {pendingLabel ?? children}
        </>
      ) : (
        children
      )}
    </button>
  );
}

export function ItemList({ items, className }: { items: CounterOrderItem[]; className?: string }) {
  return (
    <ul className={cn("space-y-0.5 text-[17px] leading-snug", className)}>
      {items.map((item) => (
        <li key={item.id} className="flex gap-2">
          <span className="font-counter-tight w-7 shrink-0 text-right text-lg font-bold">{item.quantity}</span>
          <span className="min-w-0 break-words">{item.name}</span>
        </li>
      ))}
    </ul>
  );
}

// "2× Karahi, 1× Naan" on one or two lines, for cards that were already read.
export function ItemLine({ items, className }: { items: CounterOrderItem[]; className?: string }) {
  return (
    <p className={cn("line-clamp-2 text-[16px] leading-snug text-(--ink)", className)}>
      {items.map((item, i) => (
        <span key={item.id}>
          {i > 0 && <span className="text-(--ink-faint)">, </span>}
          <span className="font-semibold">{item.quantity}×</span> {item.name}
        </span>
      ))}
    </p>
  );
}

// The customer's special request, highlighted like a marker on paper.
export function OrderNote({ note, compact = false }: { note: string; compact?: boolean }) {
  return (
    <p
      className={cn(
        "flex gap-2 rounded-lg bg-(--note) font-semibold leading-snug text-(--note-ink)",
        compact ? "px-2.5 py-1 text-[14px]" : "px-3 py-2 text-[15px]",
      )}
    >
      <MessageSquareText className={cn("shrink-0", compact ? "mt-px size-4" : "mt-0.5 size-[18px]")} aria-hidden />
      <span className={cn("min-w-0 break-words", compact && "line-clamp-1")}>
        <span className="sr-only">Note: </span>
        {note}
      </span>
    </p>
  );
}

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2.5 px-6 py-10 text-center text-(--ink-soft)">
      <div className="grid size-14 place-items-center rounded-full bg-(--surface) text-(--ink-faint) [&_svg]:size-7">{icon}</div>
      <p className="text-lg font-semibold text-(--ink)">{title}</p>
      <p className="max-w-[32ch] text-[15px] leading-relaxed">{children}</p>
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

// Shown in place of a card that just left its list while staff were using
// the list, so nothing below it moves. Same size as the card it replaces.
export function DoneOverlay({ text }: { text: string }) {
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center rounded-[inherit] bg-(--surface)/88 backdrop-blur-[1px]">
      <p className="flex items-center gap-2 rounded-full bg-(--board) px-4 py-2 text-[15px] font-semibold text-(--ink-soft)">{text}</p>
    </div>
  );
}

export function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}
