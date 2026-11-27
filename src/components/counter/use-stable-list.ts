"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { stableOrder } from "@/lib/stable-order";

const IDLE_MS = 6_000;
const LEAVE_MS = 400;

// A column is "in use" while the pointer moves over it (or a finger touched
// it) in the last few seconds. While in use its list is frozen (stableOrder):
// nothing slides under the pointer. Resting the mouse for IDLE_MS, or leaving
// the column, lets it tidy up.
export function usePointerFreeze() {
  const [frozen, setFrozen] = useState(false);
  const timer = useRef<number | null>(null);
  const arm = useCallback((ms: number) => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setFrozen(false), ms);
  }, []);
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );
  const active = useCallback(() => {
    setFrozen(true);
    arm(IDLE_MS);
  }, [arm]);
  const leave = useCallback(() => arm(LEAVE_MS), [arm]);
  return { frozen, bind: { onPointerEnter: active, onPointerMove: active, onPointerDown: active, onPointerLeave: leave } };
}

export type StableEntry<T> = { id: string; item: T; gone: boolean };

// The list as shown: the frozen order, plus placeholders ("gone") for items
// that left while the list was frozen.
export function useStableList<T extends { id: string }>(items: T[], frozen: boolean): StableEntry<T>[] {
  const [previous, setPrevious] = useState(items);
  const [order, setOrder] = useState<string[]>(() => items.map((i) => i.id));
  const [ghosts, setGhosts] = useState<ReadonlyMap<string, T>>(() => new Map());

  // State derived from props, adjusted while rendering (React's documented pattern).
  let nextGhosts = ghosts;
  if (previous !== items) {
    const present = new Set(items.map((i) => i.id));
    const updated = new Map(frozen ? ghosts : []);
    if (frozen) for (const item of previous) if (!present.has(item.id)) updated.set(item.id, item);
    for (const id of present) updated.delete(id);
    nextGhosts = updated;
    setPrevious(items);
    setGhosts(updated);
  } else if (!frozen && ghosts.size > 0) {
    nextGhosts = new Map();
    setGhosts(nextGhosts);
  }

  const byId = new Map(items.map((i) => [i.id, i]));
  const nextOrder = stableOrder(order, items.map((i) => i.id), frozen).filter(
    (id) => byId.has(id) || nextGhosts.has(id),
  );
  if (nextOrder.length !== order.length || nextOrder.some((id, i) => id !== order[i])) setOrder(nextOrder);

  return nextOrder.flatMap((id): StableEntry<T>[] => {
    const item = byId.get(id);
    if (item) return [{ id, item, gone: false }];
    const ghost = nextGhosts.get(id);
    return ghost ? [{ id, item: ghost, gone: true }] : [];
  });
}
