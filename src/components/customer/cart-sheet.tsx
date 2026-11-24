"use client";

import { Loader2, ShoppingBag, Trash2 } from "lucide-react";
import type { CSSProperties } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { formatPrice } from "@/lib/format";
import { Stepper } from "./bits";
import { BRAND_SCOPE } from "./brand";
import { MAX_QUANTITY, NOTE_MAX, type Cart } from "./use-cart";

// C-05 cart view and C-06 Place Order.
export function CartSheet({
  open,
  onOpenChange,
  cart,
  currency,
  tableLabel,
  notesEnabled,
  placing,
  error,
  onPlaceOrder,
  brand,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cart: Cart;
  currency: string;
  tableLabel: string;
  notesEnabled: boolean;
  placing: boolean;
  error: string | null;
  onPlaceOrder: () => void;
  brand: CSSProperties;
}) {
  const empty = cart.lines.length === 0;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        style={brand}
        className={`${BRAND_SCOPE} mx-auto max-h-[92dvh] max-w-md gap-0 rounded-t-3xl border-0 bg-(--diner-card) p-0 text-(--diner-ink)`}
      >
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-black/15" aria-hidden />
        <div className="px-5 pt-3 pb-3">
          <SheetTitle className="font-display text-2xl font-semibold tracking-tight">Your order</SheetTitle>
          <SheetDescription className="text-sm text-(--diner-muted)">For table {tableLabel}</SheetDescription>
        </div>

        {empty ? (
          <div className="flex flex-col items-center px-6 pt-6 pb-10 text-center">
            <ShoppingBag className="size-8 text-(--diner-muted)" aria-hidden />
            <p className="font-display mt-3 text-lg font-semibold">Your cart is empty</p>
            <p className="mt-1 text-sm text-(--diner-muted)">Tap Add on any dish to start your order.</p>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="mt-6 h-12 rounded-full bg-(--brand) px-6 font-semibold text-(--brand-fg)"
            >
              Browse the menu
            </button>
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5">
              <ul className="divide-y divide-(--diner-rule) border-y border-(--diner-rule)">
                {cart.lines.map(({ item, quantity }) => (
                  <li key={item.id} className="flex items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-display leading-snug font-semibold">{item.name}</p>
                      <p className="mt-0.5 text-sm text-(--diner-muted) tabular-nums">
                        {formatPrice(currency, item.price * quantity)}
                      </p>
                    </div>
                    <Stepper
                      size="sm"
                      quantity={quantity}
                      name={item.name}
                      max={MAX_QUANTITY}
                      onChange={(q) => cart.setQuantity(item, q)}
                      className="w-[7.25rem]"
                    />
                    <button
                      type="button"
                      onClick={() => cart.setQuantity(item, 0)}
                      aria-label={`Remove ${item.name}`}
                      className="-mr-2 grid size-11 place-items-center rounded-full text-(--diner-muted) active:bg-black/5"
                    >
                      <Trash2 className="size-[1.1rem]" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>

              {notesEnabled && (
                <div className="py-4">
                  <label htmlFor="order-note" className="text-[0.9375rem] font-medium">
                    Any special request?
                  </label>
                  <textarea
                    id="order-note"
                    value={cart.note}
                    onChange={(e) => cart.setNote(e.target.value)}
                    maxLength={NOTE_MAX}
                    rows={2}
                    placeholder="For example: less spicy, no onions"
                    className="mt-2 block w-full resize-none rounded-xl border border-(--diner-rule) bg-(--diner-page) px-3.5 py-3 text-base outline-none placeholder:text-(--diner-muted)/70 focus:border-(--brand) focus:ring-3 focus:ring-(--brand-line)"
                    aria-describedby="order-note-count"
                  />
                  <p id="order-note-count" className="mt-1 text-right text-xs text-(--diner-muted) tabular-nums">
                    {cart.note.length}/{NOTE_MAX}
                  </p>
                </div>
              )}
            </div>

            <div className="border-t border-(--diner-rule) px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <div className="flex items-baseline justify-between">
                <span className="text-(--diner-muted)">Total</span>
                <span className="font-display text-2xl font-semibold tabular-nums">{formatPrice(currency, cart.total)}</span>
              </div>
              {error && (
                <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
                  {error}
                </p>
              )}
              <button
                type="button"
                onClick={onPlaceOrder}
                disabled={placing}
                aria-busy={placing}
                className="mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-(--brand) text-[1.0625rem] font-semibold text-(--brand-fg) shadow-lg shadow-black/10 transition active:scale-[0.99] disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--brand)"
              >
                {placing ? (
                  <>
                    <Loader2 className="size-5 animate-spin" aria-hidden />
                    Placing order…
                  </>
                ) : (
                  "Place order"
                )}
              </button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
