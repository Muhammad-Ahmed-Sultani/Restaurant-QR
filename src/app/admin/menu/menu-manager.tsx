"use client";

import { useState } from "react";
import { Plus, Tags } from "lucide-react";
import { useAction } from "@/components/admin/use-action";
import { EmptyState } from "@/components/admin/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createCategory } from "./actions";
import { CategoryCard } from "./category-card";
import type { MenuCategory, MenuItem } from "./types";

export function MenuManager({
  restaurantId,
  currency,
  categories,
  items,
}: {
  restaurantId: string;
  currency: string;
  categories: MenuCategory[];
  items: MenuItem[];
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { pending, run } = useAction();

  function addCategory(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    run(() => createCategory({ name }), {
      success: "Category added",
      onDone: (result) => {
        if (result.ok) setName("");
        else setError(result.fieldErrors?.name ?? null);
      },
    });
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardContent>
          <form onSubmit={addCategory} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-2">
              <Label htmlFor="new-category">New category</Label>
              <Input
                id="new-category"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="For example Starters, Mains, Drinks"
                maxLength={60}
                className="h-11"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "new-category-error" : undefined}
              />
              {error && (
                <p id="new-category-error" role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
            <Button type="submit" className="h-11 px-4" disabled={pending}>
              <Plus aria-hidden />
              Add category
            </Button>
          </form>
        </CardContent>
      </Card>

      {categories.length === 0 ? (
        <EmptyState
          icon={<Tags className="size-5" aria-hidden />}
          title="Your menu is empty"
          description="Start with a category such as Starters or Drinks. Then add the dishes that belong in it."
        />
      ) : (
        <div className="space-y-4">
          {categories.map((category, index) => (
            <CategoryCard
              key={category.id}
              category={category}
              items={items.filter((item) => item.category_id === category.id)}
              categories={categories}
              restaurantId={restaurantId}
              currency={currency}
              isFirst={index === 0}
              isLast={index === categories.length - 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}
