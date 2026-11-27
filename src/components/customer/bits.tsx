"use client";

import Image from "next/image";
import { Minus, Plus, Trash2 } from "lucide-react";
import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import { cn } from "cn";
import type { BrandView } from "@/brands/types";

// Small shared pieces for the customer app.

// The restaurant's brand for this page. Popups (sheets, dialogs, chat) render
// outside the page root, so they put the same scope on their own root.
export const BrandContext = createContext<BrandView | null>(null);

export function BrandProvider({ brand, children }: { brand: BrandView; children: ReactNode }) {
  return <BrandContext.Provider value={brand}>{children}</BrandContext.Provider>;
}

export function useBrandScope(className?: string): { className: string; style: CSSProperties } {
  const brand = useContext(BrandContext);
  return {
    className: cn("diner", brand?.fontClassName, className),
    style: (brand?.vars ?? {}) as CSSProperties,
  };
}

export const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--brand-ink)";

// Quantity control. At 1 the minus becomes a bin, so removing is obvious.
export function Stepper({
  quantity,
  name,
  onChange,
  max,
  tone = "solid",
  className,
}: {
  quantity: number;
  name: string;
  onChange: (next: number) => void;
  max: number;
  tone?: "solid" | "soft";
  className?: string;
}) {
  const button = cn(
    "grid size-11 shrink-0 place-items-center rounded-full transition-[transform,background-color] active:scale-90 disabled:opacity-35",
    FOCUS_RING,
  );
  const last = quantity <= 1;
  return (
    <div
      className={cn(
        "flex h-11 items-center justify-between rounded-full",
        tone === "solid"
          ? "bg-(--brand) text-(--brand-fg) shadow-[0_6px_16px_-6px_rgb(0_0_0/0.35)]"
          : "bg-(--brand-soft) text-(--brand-ink)",
        className,
      )}
    >
      <button
        type="button"
        className={button}
        onClick={() => onChange(quantity - 1)}
        aria-label={last ? `Remove ${name}` : `Remove one ${name}`}
      >
        {last ? (
          <Trash2 className="size-[1.05rem]" aria-hidden strokeWidth={2.25} />
        ) : (
          <Minus className="size-4" aria-hidden strokeWidth={2.5} />
        )}
      </button>
      <span className="min-w-6 text-center text-base font-semibold tabular-nums" aria-live="polite">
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

// Square dish photo: one crop for every dish, tinted while it loads.
export function DishPhoto({
  src,
  name,
  sizes,
  className,
}: {
  src: string;
  name: string;
  sizes: string;
  className?: string;
}) {
  return (
    <div className={cn("relative aspect-square overflow-hidden bg-(--brand-soft)", className)}>
      <Image src={src} alt={name} fill sizes={sizes} className="object-cover" />
    </div>
  );
}

export function RestaurantLogo({ logo, className }: { logo: BrandView["logo"]; className?: string }) {
  if (!logo) return null;
  return (
    <div className={cn("relative shrink-0 overflow-hidden rounded-2xl bg-white", className)}>
      <Image src={logo.src} alt="" fill sizes="56px" className="object-contain" priority />
    </div>
  );
}

// Centered message for empty and error screens.
export function Blank({
  icon,
  title,
  children,
  action,
  className,
}: {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center px-8 text-center", className)}>
      <div className="grid size-16 place-items-center rounded-full bg-(--brand-soft) text-(--brand-ink) [&_svg]:size-7">
        {icon}
      </div>
      <p className="font-display mt-5 text-[1.375rem] leading-tight font-semibold tracking-tight text-balance">{title}</p>
      {children && <div className="mt-2 max-w-[19rem] text-[0.9375rem] leading-relaxed text-(--diner-muted)">{children}</div>}
      {action && <div className="mt-7">{action}</div>}
    </div>
  );
}

export function PrimaryButton({
  children,
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "flex h-14 items-center justify-center gap-2 rounded-2xl bg-(--brand) px-6 text-[1.0625rem] font-semibold text-(--brand-fg) shadow-[0_10px_24px_-12px_rgb(0_0_0/0.45)] transition active:scale-[0.98] disabled:opacity-60",
        FOCUS_RING,
        className,
      )}
    >
      {children}
    </button>
  );
}

export function SecondaryButton({
  children,
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "flex h-12 items-center justify-center gap-2 rounded-2xl bg-(--diner-sunken) px-5 text-base font-semibold text-(--diner-ink) transition active:scale-[0.98]",
        FOCUS_RING,
        className,
      )}
    >
      {children}
    </button>
  );
}
