"use client";

import { Loader2, ShoppingBag } from "lucide-react";
import { formatPrice } from "@/lib/format";
import { Blank, PrimaryButton, Stepper } from "./bits";
import { DinerSheet } from "./diner-sheet";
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
}) {
  // Just ordered: the cart is already empty while the sheet slides away, so
  // show nothing rather than flashing "empty".
  const empty = cart.lines.length === 0;

  return (
    <DinerSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Your order"
      description={`For table ${tableLabel}`}
      footer={
        empty ? undefined : (
          <>
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-base text-(--diner-muted)">
                Total for {cart.count} {cart.count === 1 ? "item" : "items"}
              </span>
              <span className="font-display text-[1.75rem] leading-none font-semibold tabular-nums">
                {formatPrice(currency, cart.total)}
              </span>
            </div>
            {error && (
              <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3.5 py-2.5 text-[0.9375rem] text-red-800">
                {error}
              </p>
            )}
            <PrimaryButton onClick={onPlaceOrder} disabled={placing} aria-busy={placing} className="mt-4 w-full">
              {placing ? (
                <>
                  <Loader2 className="size-5 animate-spin" aria-hidden />
                  Placing order…
                </>
              ) : (
                "Place order"
              )}
            </PrimaryButton>
          </>
        )
      }
    >
      {empty && !open ? null : empty ? (
        <Blank
          icon={<ShoppingBag aria-hidden />}
          title="Your order is empty"
          className="pt-4 pb-10"
          action={
            <PrimaryButton onClick={() => onOpenChange(false)} className="h-12 text-base">
              Browse the menu
            </PrimaryButton>
          }
        >
          Tap Add on any dish to start your order.
        </Blank>
      ) : (
        <>
          <ul className="divide-y divide-(--diner-rule) border-y border-(--diner-rule)">
            {cart.lines.map(({ item, quantity }) => (
              <li key={item.id} className="flex items-center gap-3 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="leading-snug font-semibold">{item.name}</p>
                  <p className="mt-0.5 text-[0.9375rem] text-(--diner-muted) tabular-nums">
                    {formatPrice(currency, item.price * quantity)}
                  </p>
                </div>
                <Stepper
                  tone="soft"
                  quantity={quantity}
                  name={item.name}
                  max={MAX_QUANTITY}
                  onChange={(q) => cart.setQuantity(item, q)}
                  className="w-[7.25rem]"
                />
              </li>
            ))}
          </ul>

          {notesEnabled && (
            <div className="pt-5 pb-4">
              <label htmlFor="order-note" className="text-base font-semibold">
                Any special request?
              </label>
              <textarea
                id="order-note"
                value={cart.note}
                onChange={(e) => cart.setNote(e.target.value)}
                maxLength={NOTE_MAX}
                rows={2}
                placeholder="For example: less spicy, no onions"
                className="mt-2 block w-full resize-none rounded-2xl border border-(--diner-rule) bg-(--diner-page) px-4 py-3 text-base outline-none placeholder:text-(--diner-muted) focus:border-(--brand-ink) focus:ring-3 focus:ring-(--brand-line)"
                aria-describedby="order-note-count"
              />
              <p id="order-note-count" className="mt-1.5 text-right text-xs text-(--diner-muted) tabular-nums">
                {cart.note.length}/{NOTE_MAX}
              </p>
            </div>
          )}
          {!notesEnabled && <div className="h-4" />}
        </>
      )}
    </DinerSheet>
  );
}
