import Image from "next/image";
import { Minus, Plus } from "lucide-react";
import { cn } from "cn";

// Small shared pieces for the customer app. No hooks, usable on the server too.

export function Stepper({
  quantity,
  name,
  onChange,
  max,
  size = "md",
  className,
}: {
  quantity: number;
  name: string;
  onChange: (next: number) => void;
  max: number;
  size?: "md" | "sm";
  className?: string;
}) {
  const button =
    "grid size-11 place-items-center rounded-full transition-colors active:scale-95 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--brand)";
  return (
    <div
      className={cn(
        "flex items-center justify-between rounded-full",
        size === "md" ? "bg-(--brand) text-(--brand-fg) shadow-md shadow-black/10" : "bg-(--brand-soft) text-(--diner-ink)",
        className,
      )}
    >
      <button type="button" className={button} onClick={() => onChange(quantity - 1)} aria-label={`Remove one ${name}`}>
        <Minus className="size-4" aria-hidden strokeWidth={2.5} />
      </button>
      <span className="font-display min-w-6 text-center text-base font-semibold tabular-nums" aria-live="polite">
        {quantity}
      </span>
      <button
        type="button"
        className={button}
        onClick={() => onChange(quantity + 1)}
        disabled={quantity >= max}
        aria-label={`Add one more ${name}`}
      >
        <Plus className="size-4" aria-hidden strokeWidth={2.5} />
      </button>
    </div>
  );
}

// Dish photo, or a quiet monogram tile in the brand tint when there is none.
export function DishPhoto({ src, name, className }: { src: string | null; name: string; className?: string }) {
  return (
    <div className={cn("relative overflow-hidden rounded-2xl bg-(--brand-soft)", className)}>
      {src ? (
        <Image src={src} alt={name} fill sizes="112px" className="object-cover" />
      ) : (
        <span
          aria-hidden
          className="font-display absolute inset-0 grid place-items-center text-4xl font-semibold text-(--brand) opacity-60 select-none"
        >
          {name.trim().charAt(0).toUpperCase()}
        </span>
      )}
    </div>
  );
}

export function RestaurantMark({ logo, name, className }: { logo: string | null; name: string; className?: string }) {
  return (
    <div
      className={cn(
        "relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-(--brand) text-(--brand-fg)",
        className,
      )}
    >
      {logo ? (
        <Image src={logo} alt="" fill sizes="48px" className="bg-white object-contain" priority />
      ) : (
        <span aria-hidden className="font-display text-xl font-bold">
          {name.trim().charAt(0).toUpperCase()}
        </span>
      )}
    </div>
  );
}
