"use client";

import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "cn";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { FOCUS_RING, useBrandScope } from "./bits";

// Bottom sheet for the customer app (cart, bill): title, close button, body,
// and an optional footer that stays put while the body scrolls.
// `bare`: the title is for screen readers only and the body neither scrolls
// nor pads; the content fills the sheet and brings its own close button (the
// digital bill, which keeps its own parts in view).
export function DinerSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  bare = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  bare?: boolean;
}) {
  const scope = useBrandScope(
    cn(
      "mx-auto max-w-md gap-0 rounded-t-[1.75rem] border-0 p-0 text-(--diner-ink) shadow-[0_-12px_40px_-12px_rgb(0_0_0/0.25)]",
      bare ? "max-h-[96dvh] bg-(--diner-page)" : "max-h-[92dvh] bg-(--diner-card)",
    ),
  );
  if (bare) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="bottom" showCloseButton={false} style={scope.style} className={scope.className}>
          <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-black/12" aria-hidden />
          <SheetTitle className="sr-only">{title}</SheetTitle>
          {description && <SheetDescription className="sr-only">{description}</SheetDescription>}
          <div className="flex min-h-0 flex-1 flex-col">{children}</div>
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" showCloseButton={false} style={scope.style} className={scope.className}>
        <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-black/12" aria-hidden />
        <div className="flex items-start gap-3 px-5 pt-3 pb-4">
          <div className="min-w-0 flex-1 pt-1">
            <SheetTitle className="font-display text-[1.625rem] leading-tight font-semibold tracking-tight text-(--diner-ink)">
              {title}
            </SheetTitle>
            {description && (
              <SheetDescription className="mt-0.5 text-[0.9375rem] text-(--diner-muted)">{description}</SheetDescription>
            )}
          </div>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Close"
            className={cn(
              "-mr-1.5 grid size-11 shrink-0 place-items-center rounded-full bg-(--diner-sunken) text-(--diner-ink) transition active:scale-95",
              FOCUS_RING,
            )}
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5">{children}</div>
        {footer && (
          <div className="border-t border-(--diner-rule) px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {footer}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
