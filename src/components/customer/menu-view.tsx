"use client";

import { Plus, UtensilsCrossed } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { formatPrice } from "@/lib/format";
import type { MenuCategory, MenuItem } from "@/lib/customer/types";
import { Blank, DishPhoto, FOCUS_RING, Stepper } from "./bits";
import { MAX_QUANTITY, type Cart } from "./use-cart";

// C-03: sticky category bar + sections of dishes. C-04: Add turns into a stepper.
// `stickyTop` is the height of the view switch that sits above the bar.
export function MenuView({
  categories,
  currency,
  cart,
  visible,
  stickyTop,
}: {
  categories: MenuCategory[];
  currency: string;
  cart: Cart;
  visible: boolean;
  stickyTop: number;
}) {
  const [active, setActive] = useState(categories[0]?.id ?? "");
  const bar = useRef<HTMLElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const lockUntil = useRef(0);

  // Bottom edge of everything sticky at the top: sections start below it.
  const stickyBottom = useCallback(() => bar.current?.getBoundingClientRect().bottom ?? stickyTop, [stickyTop]);

  // Highlight the category whose section is under the bar. Ignored while the
  // Orders view is showing; recomputed when the menu becomes visible again.
  useEffect(() => {
    if (!visible) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      if (Date.now() < lockUntil.current) return;
      const edge = stickyBottom() + 24;
      let current = categories[0]?.id ?? "";
      for (const category of categories) {
        const el = document.getElementById(`cat-${category.id}`);
        if (el && el.getBoundingClientRect().top <= edge) current = category.id;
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
  }, [categories, visible, stickyBottom]);

  // Keep the active tab visible inside the horizontal strip.
  useEffect(() => {
    const row = strip.current;
    const tab = row?.querySelector<HTMLElement>(`[data-id="${active}"]`);
    if (!row || !tab) return;
    row.scrollTo({ left: tab.offsetLeft - row.clientWidth / 2 + tab.clientWidth / 2, behavior: "smooth" });
  }, [active]);

  const jumpTo = useCallback(
    (id: string) => {
      const el = document.getElementById(`cat-${id}`);
      if (!el) return;
      setActive(id);
      lockUntil.current = Date.now() + 700; // ignore scroll updates while it glides
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const barHeight = bar.current?.offsetHeight ?? 0;
      window.scrollTo({
        top: el.getBoundingClientRect().top + window.scrollY - stickyTop - barHeight + 1,
        behavior: reduce ? "auto" : "smooth",
      });
    },
    [stickyTop],
  );

  if (categories.length === 0) {
    return (
      <Blank icon={<UtensilsCrossed aria-hidden />} title="The menu isn't ready yet" className="pt-16 pb-10">
        Please ask the staff.
      </Blank>
    );
  }

  return (
    <>
      <nav
        ref={bar}
        aria-label="Menu categories"
        style={{ top: stickyTop }}
        className="sticky z-20 border-b border-(--diner-rule) bg-(--diner-page)/92 backdrop-blur-md"
      >
        <div ref={strip} className="no-scrollbar flex gap-1 overflow-x-auto px-3">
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
                  "relative h-12 shrink-0 px-3 text-[0.9375rem] whitespace-nowrap transition-colors -outline-offset-4",
                  FOCUS_RING,
                  isActive ? "font-semibold text-(--diner-ink)" : "font-medium text-(--diner-muted)",
                )}
              >
                {category.name}
                <span
                  aria-hidden
                  className={cn(
                    "absolute inset-x-3 bottom-0 h-[3px] rounded-full bg-(--brand-ink) transition-transform duration-200",
                    isActive ? "scale-x-100" : "scale-x-0",
                  )}
                />
              </button>
            );
          })}
        </div>
      </nav>

      <div className="px-4">
        {categories.map((category) => (
          <section key={category.id} id={`cat-${category.id}`} aria-labelledby={`h-${category.id}`} className="pt-8">
            <h2 id={`h-${category.id}`} className="font-display text-[1.5rem] leading-tight font-semibold tracking-tight">
              {category.name}
            </h2>
            <ul className="mt-1">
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
        <p className="pt-10 pb-4 text-center text-sm text-(--diner-muted)">That&apos;s the whole menu.</p>
      </div>
    </>
  );
}

// One dish. With a photo, the photo leads on the right and the Add control
// sits on its lower edge; without one, the same text column with the control
// on the right of the price. Add controls are always on the right, so the chat
// button (bottom left) never covers one.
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
  const control =
    quantity === 0 ? (
      <button
        type="button"
        onClick={() => onChange(1)}
        aria-label={`Add ${item.name}`}
        className={cn(
          "flex h-11 items-center gap-1.5 rounded-full bg-(--diner-card) pr-5 pl-4 text-[0.9375rem] font-semibold text-(--brand-ink) shadow-[0_4px_14px_-6px_rgb(0_0_0/0.3)] ring-1 ring-black/[0.07] transition-transform active:scale-95",
          FOCUS_RING,
        )}
      >
        <Plus className="size-[1.05rem]" aria-hidden strokeWidth={2.75} />
        Add
      </button>
    ) : (
      <Stepper
        quantity={quantity}
        name={item.name}
        max={MAX_QUANTITY}
        onChange={onChange}
        className="animate-in zoom-in-95 fade-in w-[7.5rem] duration-150"
      />
    );

  const text = (
    <div className="min-w-0 flex-1">
      <h3 className="font-display text-[1.125rem] leading-snug font-semibold text-pretty">{item.name}</h3>
      {item.description && (
        <p className="mt-1 line-clamp-2 text-[0.9375rem] leading-relaxed text-(--diner-muted)">{item.description}</p>
      )}
      <p className="mt-2.5 text-base font-semibold tabular-nums">{formatPrice(currency, item.price)}</p>
    </div>
  );

  if (item.image_url) {
    return (
      <article className="flex gap-4 pt-5 pb-8">
        {text}
        <div className="relative w-[7.5rem] shrink-0 min-[400px]:w-[8.25rem]">
          <DishPhoto
            src={item.image_url}
            name={item.name}
            sizes="(min-width: 400px) 132px, 120px"
            className="rounded-[1.25rem]"
          />
          <div className="absolute inset-x-0 -bottom-4 flex justify-center">{control}</div>
        </div>
      </article>
    );
  }

  return (
    <article className="flex items-end gap-4 py-5">
      {text}
      <div className="flex w-[7.5rem] shrink-0 justify-center min-[400px]:w-[8.25rem]">{control}</div>
    </article>
  );
}
