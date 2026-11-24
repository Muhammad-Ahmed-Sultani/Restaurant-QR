"use client";

import { useOptimistic } from "react";
import Image from "next/image";
import { ArrowDown, ArrowUp, ImageOff, Pencil, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { useAction } from "@/components/admin/use-action";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { formatMoney } from "@/lib/format";
import { deleteMenuItem, moveMenuItem, setItemAvailable } from "./actions";
import { ItemDialog } from "./item-dialog";
import type { MenuCategory, MenuItem } from "./types";

export function ItemRow({
  item,
  categories,
  restaurantId,
  currency,
  isFirst,
  isLast,
}: {
  item: MenuItem;
  categories: MenuCategory[];
  restaurantId: string;
  currency: string;
  isFirst: boolean;
  isLast: boolean;
}) {
  const { pending, run } = useAction();
  // Flips instantly, then settles on whatever the server saved.
  const [available, setAvailable] = useOptimistic(item.is_available);
  const switchId = `available-${item.id}`;

  function toggleAvailable(next: boolean) {
    run(
      async () => {
        setAvailable(next);
        return setItemAvailable({ id: item.id, is_available: next });
      },
      { success: next ? `${item.name} is back in stock` : `${item.name} marked out of stock` },
    );
  }

  return (
    <li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <div className="relative flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted">
          {item.image_url ? (
            <Image src={item.image_url} alt={item.name} fill sizes="64px" className="object-cover" />
          ) : (
            <ImageOff className="size-5 text-muted-foreground" aria-hidden />
          )}
        </div>
        <div className="min-w-0">
          <p className={`truncate font-medium ${available ? "" : "text-muted-foreground line-through"}`}>{item.name}</p>
          <p className="text-sm font-medium tabular-nums">{formatMoney(currency, item.price)}</p>
          {item.description && <p className="line-clamp-1 text-sm text-muted-foreground">{item.description}</p>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 sm:justify-end">
        <label
          htmlFor={switchId}
          className="flex min-h-11 basis-full cursor-pointer items-center gap-2 rounded-lg px-3 text-sm hover:bg-muted sm:basis-auto"
        >
          <Switch id={switchId} checked={!available} onCheckedChange={(checked) => toggleAvailable(!checked)} />
          Out of stock
        </label>
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          disabled={isFirst || pending}
          onClick={() => run(() => moveMenuItem({ id: item.id, direction: "up" }))}
        >
          <ArrowUp aria-hidden />
          <span className="sr-only">Move {item.name} up</span>
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          disabled={isLast || pending}
          onClick={() => run(() => moveMenuItem({ id: item.id, direction: "down" }))}
        >
          <ArrowDown aria-hidden />
          <span className="sr-only">Move {item.name} down</span>
        </Button>
        <ItemDialog
          item={item}
          restaurantId={restaurantId}
          currency={currency}
          categories={categories}
          defaultCategoryId={item.category_id}
          trigger={
            <Button variant="ghost" size="icon" className="size-11">
              <Pencil aria-hidden />
              <span className="sr-only">Edit {item.name}</span>
            </Button>
          }
        />
        <ConfirmDialog
          trigger={
            <Button variant="ghost" size="icon" className="size-11 text-destructive hover:text-destructive">
              <Trash2 aria-hidden />
              <span className="sr-only">Delete {item.name}</span>
            </Button>
          }
          title={`Delete "${item.name}"?`}
          description="It disappears from your menu for good. Past orders keep their own record of it."
          confirmLabel="Delete item"
          onConfirm={() => run(() => deleteMenuItem({ id: item.id }), { success: "Item deleted" })}
        />
      </div>
    </li>
  );
}
