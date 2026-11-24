"use client";

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { z } from "zod";
import type { MenuItem, MenuResponse } from "@/lib/customer/types";

// Cart = React state mirrored to localStorage under "cart:{token}" (SRS C-04).
// Only ids, names (for messages) and quantities are saved. Prices always come
// from the current menu, and the server reads them again from the database.

const savedCartSchema = z.object({
  lines: z.array(z.object({ id: z.string(), name: z.string(), quantity: z.number().int().min(1).max(50) })),
  note: z.string().max(300),
});
type SavedCart = z.infer<typeof savedCartSchema>;
const EMPTY: SavedCart = { lines: [], note: "" };

export const MAX_QUANTITY = 50;
export const NOTE_MAX = 300;

// localStorage is the source of truth. The in-memory map is only used when
// storage is blocked (some private modes), so the cart still works on the page.
const fallback = new Map<string, string>();
const listeners = new Set<() => void>();
const storageKey = (token: string) => `cart:${token}`;

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab of the same table changed the cart.
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith("cart:")) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function snapshot(token: string): string {
  try {
    return window.localStorage.getItem(storageKey(token)) ?? "";
  } catch {
    return fallback.get(token) ?? "";
  }
}

function save(token: string, cart: SavedCart) {
  const value = cart.lines.length === 0 && cart.note === "" ? "" : JSON.stringify(cart);
  try {
    if (value) window.localStorage.setItem(storageKey(token), value);
    else window.localStorage.removeItem(storageKey(token));
  } catch {
    fallback.set(token, value);
  }
  emit();
}

function parse(raw: string): SavedCart {
  if (!raw) return EMPTY;
  try {
    const result = savedCartSchema.safeParse(JSON.parse(raw));
    return result.success ? result.data : EMPTY;
  } catch {
    return EMPTY;
  }
}

export type CartLine = { item: MenuItem; quantity: number };

export function useCart(token: string, menu: MenuResponse) {
  const raw = useSyncExternalStore(subscribe, () => snapshot(token), () => "");
  const saved = useMemo(() => parse(raw), [raw]);

  // The server render has no cart. Ask subscribers to read storage once the
  // page is hydrated, so a saved cart always appears on load.
  useEffect(() => emit(), []);

  const menuItems = useMemo(
    () => new Map(menu.categories.flatMap((c) => c.items).map((item) => [item.id, item])),
    [menu],
  );

  // Reconcile with the fresh menu: drop what is no longer available and say so.
  useEffect(() => {
    const removed = saved.lines.filter((line) => !menuItems.has(line.id));
    if (removed.length === 0) return;
    save(token, { ...saved, lines: saved.lines.filter((line) => menuItems.has(line.id)) });
    const names = removed.map((line) => line.name).join(", ");
    toast.warning(
      removed.length === 1
        ? `${names} is no longer available, so it was taken out of your cart.`
        : `${names} are no longer available, so they were taken out of your cart.`,
    );
  }, [saved, menuItems, token]);

  const lines: CartLine[] = useMemo(
    () =>
      saved.lines.flatMap((line) => {
        const item = menuItems.get(line.id);
        return item ? [{ item, quantity: line.quantity }] : [];
      }),
    [saved, menuItems],
  );

  const quantities = useMemo(() => new Map(lines.map((l) => [l.item.id, l.quantity])), [lines]);
  const count = lines.reduce((sum, l) => sum + l.quantity, 0);
  const totalCents = lines.reduce((sum, l) => sum + Math.round(l.item.price * 100) * l.quantity, 0);

  const setQuantity = useCallback(
    (item: MenuItem, quantity: number) => {
      const current = parse(snapshot(token));
      const next = Math.max(0, Math.min(MAX_QUANTITY, quantity));
      const exists = current.lines.some((l) => l.id === item.id);
      const linesNext =
        next === 0
          ? current.lines.filter((l) => l.id !== item.id)
          : exists
            ? current.lines.map((l) => (l.id === item.id ? { ...l, name: item.name, quantity: next } : l))
            : [...current.lines, { id: item.id, name: item.name, quantity: next }];
      save(token, { ...current, lines: linesNext });
    },
    [token],
  );

  const setNote = useCallback(
    (note: string) => save(token, { ...parse(snapshot(token)), note: note.slice(0, NOTE_MAX) }),
    [token],
  );

  const removeIds = useCallback(
    (ids: string[]) => {
      const current = parse(snapshot(token));
      save(token, { ...current, lines: current.lines.filter((l) => !ids.includes(l.id)) });
    },
    [token],
  );

  const clear = useCallback(() => save(token, EMPTY), [token]);

  return {
    lines,
    quantities,
    count,
    total: totalCents / 100,
    note: saved.note,
    setQuantity,
    setNote,
    removeIds,
    clear,
  };
}

export type Cart = ReturnType<typeof useCart>;
