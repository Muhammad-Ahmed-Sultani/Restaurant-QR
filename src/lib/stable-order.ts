// Keeps a list still while staff are using it (design goal: a new or
// re-sorted item must never slide a button under the pointer). While
// `frozen`, every item keeps its place, items that left stay as placeholders
// (shown as "done", same height) and new items are added at the end. When the
// list is not frozen it simply follows the sorted order.
// Pure; tested in stable-order.test.ts.
export function stableOrder(previous: readonly string[], next: readonly string[], frozen: boolean): string[] {
  if (!frozen) return [...next];
  const kept = new Set(previous);
  return [...previous, ...next.filter((id) => !kept.has(id))];
}
