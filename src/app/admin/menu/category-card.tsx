"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Check, Eye, EyeOff, Pencil, Plus, Trash2, UtensilsCrossed, X } from "lucide-react";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { EmptyState } from "@/components/admin/page-header";
import { useAction } from "@/components/admin/use-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { deleteCategory, moveCategory, renameCategory, setCategoryActive } from "./actions";
import { ItemDialog } from "./item-dialog";
import { ItemRow } from "./item-row";
import type { MenuCategory, MenuItem } from "./types";

export function CategoryCard({
  category,
  items,
  categories,
  restaurantId,
  currency,
  isFirst,
  isLast,
}: {
  category: MenuCategory;
  items: MenuItem[];
  categories: MenuCategory[];
  restaurantId: string;
  currency: string;
  isFirst: boolean;
  isLast: boolean;
}) {
  const { pending, run } = useAction();
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(category.name);
  const [renameError, setRenameError] = useState<string | null>(null);

  function saveName(event: React.FormEvent) {
    event.preventDefault();
    setRenameError(null);
    run(() => renameCategory({ id: category.id, name }), {
      success: "Category renamed",
      onDone: (result) => {
        if (result.ok) setRenaming(false);
        else setRenameError(result.fieldErrors?.name ?? result.error);
      },
    });
  }

  return (
    <Card className={category.is_active ? undefined : "opacity-90"}>
      <div className="flex flex-col gap-3 border-b px-4 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          {renaming ? (
            <form onSubmit={saveName} className="flex items-start gap-2">
              <div className="flex-1 space-y-1">
                <Input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  aria-label="Category name"
                  className="h-11"
                  maxLength={60}
                  autoFocus
                  aria-invalid={renameError ? true : undefined}
                />
                {renameError && (
                  <p role="alert" className="text-sm text-destructive">
                    {renameError}
                  </p>
                )}
              </div>
              <Button type="submit" size="icon" className="size-11" disabled={pending}>
                <Check aria-hidden />
                <span className="sr-only">Save name</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-11"
                onClick={() => {
                  setRenaming(false);
                  setName(category.name);
                  setRenameError(null);
                }}
              >
                <X aria-hidden />
                <span className="sr-only">Cancel rename</span>
              </Button>
            </form>
          ) : (
            <div className="flex items-center gap-2">
              <h2 className="truncate text-lg font-semibold">{category.name}</h2>
              <Badge variant={category.is_active ? "secondary" : "outline"}>
                {category.is_active ? `${items.length} ${items.length === 1 ? "item" : "items"}` : "Hidden"}
              </Badge>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1" role="group" aria-label={`${category.name} actions`}>
          <Button
            variant="ghost"
            size="icon"
            className="size-11"
            disabled={isFirst || pending}
            onClick={() => run(() => moveCategory({ id: category.id, direction: "up" }))}
          >
            <ArrowUp aria-hidden />
            <span className="sr-only">Move {category.name} up</span>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-11"
            disabled={isLast || pending}
            onClick={() => run(() => moveCategory({ id: category.id, direction: "down" }))}
          >
            <ArrowDown aria-hidden />
            <span className="sr-only">Move {category.name} down</span>
          </Button>
          <Button variant="ghost" size="icon" className="size-11" onClick={() => setRenaming(true)}>
            <Pencil aria-hidden />
            <span className="sr-only">Rename {category.name}</span>
          </Button>
          <Button
            variant="ghost"
            className="h-11 gap-2 px-3"
            disabled={pending}
            onClick={() =>
              run(() => setCategoryActive({ id: category.id, is_active: !category.is_active }), {
                success: category.is_active ? "Category hidden from customers" : "Category is visible again",
              })
            }
          >
            {category.is_active ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
            {category.is_active ? "Hide" : "Show"}
          </Button>
          <ConfirmDialog
            trigger={
              <Button variant="ghost" size="icon" className="size-11 text-destructive hover:text-destructive">
                <Trash2 aria-hidden />
                <span className="sr-only">Delete {category.name}</span>
              </Button>
            }
            title={`Delete "${category.name}"?`}
            description={
              items.length > 0
                ? `This category still has ${items.length} ${items.length === 1 ? "item" : "items"} and cannot be deleted. Hide it instead, or move or delete its items first.`
                : "This removes the category. It cannot be undone."
            }
            confirmLabel="Delete category"
            onConfirm={() => run(() => deleteCategory({ id: category.id }), { success: "Category deleted" })}
          />
        </div>
      </div>

      <div className="px-4">
        {items.length === 0 ? (
          <EmptyState
            icon={<UtensilsCrossed className="size-5" aria-hidden />}
            title="No items yet"
            description={`Add the first dish to ${category.name}.`}
          />
        ) : (
          <ul className="divide-y">
            {items.map((item, index) => (
              <ItemRow
                key={item.id}
                item={item}
                categories={categories}
                restaurantId={restaurantId}
                currency={currency}
                isFirst={index === 0}
                isLast={index === items.length - 1}
              />
            ))}
          </ul>
        )}

        <div className="pt-4">
          <ItemDialog
            restaurantId={restaurantId}
            currency={currency}
            categories={categories}
            defaultCategoryId={category.id}
            trigger={
              <Button variant="outline" className="h-11 w-full gap-2 sm:w-auto">
                <Plus aria-hidden />
                Add item to {category.name}
              </Button>
            }
          />
        </div>
      </div>
    </Card>
  );
}
