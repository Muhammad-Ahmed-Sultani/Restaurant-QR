"use client";

import { useRef, useState, type ReactElement } from "react";
import { Loader2 } from "lucide-react";
import { ImageField } from "@/components/admin/image-field";
import { useAction } from "@/components/admin/use-action";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { discardUploads } from "@/lib/image-upload";
import { saveMenuItem } from "./actions";
import type { MenuCategory, MenuItem } from "./types";

// Add (no `item`) or edit one menu item.
export function ItemDialog({
  item,
  restaurantId,
  currency,
  categories,
  defaultCategoryId,
  trigger,
}: {
  item?: MenuItem;
  restaurantId: string;
  currency: string;
  categories: MenuCategory[];
  defaultCategoryId: string;
  trigger: ReactElement;
}) {
  const [open, setOpen] = useState(false);

  // Remount the form each time the dialog opens so it always starts from the saved item.
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{item ? "Edit item" : "Add item"}</DialogTitle>
          <DialogDescription>
            {item ? "Changes appear on your menu right away." : "New items are available to order straight away."}
          </DialogDescription>
        </DialogHeader>
        <ItemForm
          item={item}
          restaurantId={restaurantId}
          currency={currency}
          categories={categories}
          defaultCategoryId={defaultCategoryId}
          onClose={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function ItemForm({
  item,
  restaurantId,
  currency,
  categories,
  defaultCategoryId,
  onClose,
}: {
  item?: MenuItem;
  restaurantId: string;
  currency: string;
  categories: MenuCategory[];
  defaultCategoryId: string;
  onClose: () => void;
}) {
  const { pending, run } = useAction();
  const [name, setName] = useState(item?.name ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [price, setPrice] = useState(item ? item.price.toFixed(2) : "");
  const [categoryId, setCategoryId] = useState(defaultCategoryId);
  const [imageUrl, setImageUrl] = useState<string | null>(item?.image_url ?? null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const uploaded = useRef<string[]>([]);

  function close(savedUrl: string | null) {
    // Delete photos that were uploaded here but are not the saved one.
    void discardUploads(
      uploaded.current.filter((url) => url !== savedUrl),
      restaurantId,
    );
    uploaded.current = [];
    onClose();
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setErrors({});
    run(
      () =>
        saveMenuItem({
          id: item?.id,
          category_id: categoryId,
          name,
          description,
          price,
          image_url: imageUrl,
        }),
      {
        success: item ? "Item saved" : "Item added",
        onDone: (result) => {
          if (result.ok) close(imageUrl);
          else setErrors(result.fieldErrors ?? {});
        },
      },
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <ImageField
        restaurantId={restaurantId}
        value={imageUrl}
        onChange={setImageUrl}
        onUploaded={(url) => uploaded.current.push(url)}
        label="Item photo"
        alt={name ? `Photo of ${name}` : "Item photo preview"}
      />

      <div className="space-y-2">
        <Label htmlFor="item-name">Name</Label>
        <Input
          id="item-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={100}
          className="h-11"
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? "item-name-error" : undefined}
        />
        <FieldError id="item-name-error" message={errors.name} />
      </div>

      <div className="space-y-2">
        <Label htmlFor="item-description">Description (optional)</Label>
        <Textarea
          id="item-description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={500}
          rows={3}
          aria-invalid={errors.description ? true : undefined}
        />
        <FieldError message={errors.description} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="item-price">Price ({currency})</Label>
          <Input
            id="item-price"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
            inputMode="decimal"
            placeholder="0.00"
            className="h-11"
            aria-invalid={errors.price ? true : undefined}
            aria-describedby={errors.price ? "item-price-error" : undefined}
          />
          <FieldError id="item-price-error" message={errors.price} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="item-category">Category</Label>
          <select
            id="item-category"
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
            className="h-11 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
                {category.is_active ? "" : " (hidden)"}
              </option>
            ))}
          </select>
          <FieldError message={errors.category_id} />
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" className="h-11" onClick={() => close(item?.image_url ?? null)}>
          Cancel
        </Button>
        <Button type="submit" className="h-11" disabled={pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          {item ? "Save changes" : "Add item"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function FieldError({ id, message }: { id?: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}
