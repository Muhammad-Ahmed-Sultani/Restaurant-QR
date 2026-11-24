"use client";

import { Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { formatPrice } from "@/lib/format";
import type { MenuCategory, MenuItem } from "@/lib/customer/types";
import { DishPhoto, Stepper } from "./bits";
import { MAX_QUANTITY, type Cart } from "./use-cart";

const NAV_HEIGHT = 60;

// C-03: sticky category bar + sections of dishes. C-04: Add turns into a stepper.
export function MenuView({
  categories,
  currency,
  cart,
  visible,
}: {
  categories: MenuCategory[];
  currency: string;
  cart: Cart;
  visible: boolean;
}) {
  const [active, setActive] = useState(categories[0]?.id ?? "");
  const nav = useRef<HTMLDivElement>(null);
  const lockUntil = useRef(0);

  // Highlight the category whose section is under the bar. Ignored while the
  // Orders tab is showing; recomputed when the menu becomes visible again.
  useEffect(() => {
    if (!visible) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      if (Date.now() < lockUntil.current) return;
      let current = categories[0]?.id ?? "";
      for (const category of categories) {
        const el = document.getElementById(`cat-${category.id}`);
        if (el && el.getBoundingClientRect().top <= NAV_HEIGHT + 24) current = category.id;
      }
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      if (atBottom && categories.length > 0) current = categories[categories.length - 1].id;
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [categories, visible]);

  // Keep the active pill visible inside the horizontal bar.
  useEffect(() => {
    const bar = nav.current;
    const pill = bar?.querySelector<HTMLElement>(`[data-id="${active}"]`);
    if (!bar || !pill) return;
    bar.scrollTo({ left: pill.offsetLeft - bar.clientWidth / 2 + pill.clientWidth / 2, behavior: "smooth" });
  }, [active]);

  const jumpTo = useCallback((id: string) => {
    const el = document.getElementById(`cat-${id}`);
    if (!el) return;
    setActive(id);
    lockUntil.current = Date.now() + 700; // ignore scroll updates while it glides
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - NAV_HEIGHT, behavior: reduce ? "auto" : "smooth" });
  }, []);

  if (categories.length === 0) {
    return (
      <div className="px-6 py-16 text-center">
        <p className="font-display text-xl font-semibold">The menu isn&apos;t ready yet.</p>
        <p className="mt-2 text-(--diner-muted)">Please ask the staff.</p>
      </div>
    );
  }

  return (
    <>
      <nav
        aria-label="Menu categories"
        className="sticky top-0 z-20 border-b border-(--diner-rule) bg-(--diner-page)/95 backdrop-blur supports-backdrop-filter:bg-(--diner-page)/85"
      >
        <div ref={nav} className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 py-2">
          {categories.map((category) => {
            const isActive = category.id === active;
            return (
              <button
                key={category.id}
                type="button"
                data-id={category.id}
                onClick={() => jumpTo(category.id)}
                aria-current={isActive ? "true" : undefined}
                className={cn(
                  "h-11 shrink-0 rounded-full px-4 text-[0.9375rem] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--brand)",
                  isActive ? "bg-(--brand) text-(--brand-fg)" : "text-(--diner-muted) active:bg-black/5",
                )}
              >
                {category.name}
              </button>
            );
          })}
        </div>
      </nav>

      <div className="px-4">
        {categories.map((category) => (
          <section key={category.id} id={`cat-${category.id}`} aria-labelledby={`h-${category.id}`} className="pt-6">
            <h2 id={`h-${category.id}`} className="font-display text-[1.375rem] leading-tight font-semibold tracking-tight">
              {category.name}
            </h2>
            <ul>
              {category.items.map((item) => (
                <li key={item.id} className="border-b border-(--diner-rule) last:border-b-0">
                  <DishRow
                    item={item}
                    currency={currency}
                    quantity={cart.quantities.get(item.id) ?? 0}
                    onChange={(q) => cart.setQuantity(item, q)}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}

function DishRow({
  item,
  currency,
  quantity,
  onChange,
}: {
  item: MenuItem;
  currency: string;
  quantity: number;
  onChange: (quantity: number) => void;
}) {
  return (
    <article className="flex gap-4 pt-4 pb-7">
      <div className="min-w-0 flex-1">
        <h3 className="font-display text-[1.0625rem] leading-snug font-semibold">{item.name}</h3>
        {item.description && (
          <p className="mt-1 line-clamp-3 text-sm leading-relaxed text-(--diner-muted)">{item.description}</p>
        )}
        <p className="font-display mt-2.5 text-base font-semibold tabular-nums">{formatPrice(currency, item.price)}</p>
      </div>
      <div className="relative shrink-0">
        <DishPhoto src={item.image_url} name={item.name} className="size-28" />
        <div className="absolute inset-x-0 -bottom-4 flex justify-center">
          {quantity === 0 ? (
            <button
              type="button"
              onClick={() => onChange(1)}
              aria-label={`Add ${item.name}`}
              className="flex h-11 items-center gap-1 rounded-full bg-white pr-5 pl-4 text-[0.9375rem] font-semibold text-(--brand) shadow-md ring-1 shadow-black/10 ring-black/5 transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--brand)"
            >
              <Plus className="size-4" aria-hidden strokeWidth={2.75} />
              Add
            </button>
          ) : (
            <Stepper
              quantity={quantity}
              name={item.name}
              max={MAX_QUANTITY}
              onChange={onChange}
              className="animate-in zoom-in-90 fade-in w-[7.5rem] duration-150"
            />
          )}
        </div>
      </div>
    </article>
  );
}
