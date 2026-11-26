import { formatPrice } from "@/lib/format";
import type { InsightsItem } from "@/lib/insights-data";

const LIST_SIZE = 5;

// Best and slowest sellers (A-06) by quantity served. Slowest sellers include
// menu items that sold nothing, and never repeat a best seller.
export function ItemLists({ items, currency }: { items: InsightsItem[]; currency: string }) {
  // items arrive sorted by quantity (then sales, then name), highest first.
  const best = items.filter((i) => i.quantity > 0).slice(0, LIST_SIZE);
  const bestKeys = new Set(best.map((i) => i.key));
  const slowest = items
    .filter((i) => !bestKeys.has(i.key) && (i.on_menu || i.quantity > 0))
    .slice(-LIST_SIZE)
    .reverse();
  const top = Math.max(1, ...items.map((i) => i.quantity));
  const money = (v: number) => formatPrice(currency, v);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ItemCard
        title="Best sellers"
        explanation="The items you sold most of on these dates."
        items={best}
        top={top}
        money={money}
        empty="Nothing was sold on these dates yet."
      />
      <ItemCard
        title="Slowest sellers"
        explanation="The items you sold least of, including menu items nobody ordered."
        items={slowest}
        top={top}
        money={money}
        empty={items.length === 0 ? "Your menu has no items yet." : "Every item you sell is already a best seller."}
      />
      {items.length > LIST_SIZE * 2 && (
        <details className="rounded-xl border bg-card text-sm lg:col-span-2">
          <summary className="flex min-h-12 cursor-pointer items-center px-4 font-medium">
            See all {items.length} items
          </summary>
          <div className="overflow-x-auto border-t">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">Item</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">Sold</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">Sales</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {items.map((item) => (
                  <tr key={item.key}>
                    <td className="px-4 py-2">
                      {item.name}
                      {!item.on_menu && <span className="text-muted-foreground"> (no longer on the menu)</span>}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{item.quantity.toLocaleString("en-US")}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{money(item.sales)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}

function ItemCard({
  title,
  explanation,
  items,
  top,
  money,
  empty,
}: {
  title: string;
  explanation: string;
  items: InsightsItem[];
  top: number;
  money: (v: number) => string;
  empty: string;
}) {
  return (
    <section className="rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{explanation}</p>
      {items.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ol className="mt-4 space-y-3">
          {items.map((item) => (
            <li key={item.key} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 font-medium">
                  {item.name}
                  {!item.on_menu && <span className="font-normal text-muted-foreground"> (no longer on the menu)</span>}
                </span>
                <span className="shrink-0 text-sm tabular-nums">
                  {item.quantity === 0 ? (
                    <span className="text-muted-foreground">Not sold</span>
                  ) : (
                    <>
                      <span className="font-medium">{item.quantity.toLocaleString("en-US")} sold</span>
                      <span className="text-muted-foreground"> · {money(item.sales)}</span>
                    </>
                  )}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-muted" aria-hidden>
                <div className="h-full rounded-full bg-primary" style={{ width: `${(item.quantity / top) * 100}%` }} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
