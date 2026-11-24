"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { getOwnerForAction, SESSION_ERROR } from "@/lib/admin-context";
import {
  categoryActiveSchema,
  collectFieldErrors,
  createCategorySchema,
  idSchema,
  itemAvailableSchema,
  menuItemSchema,
  moveSchema,
  renameCategorySchema,
} from "@/lib/admin-schemas";
import { getPublicEnv } from "@/lib/env";
import { isOwnImageUrl, MENU_IMAGES_BUCKET, storagePathFromUrl } from "@/lib/storage";

type Owner = NonNullable<Awaited<ReturnType<typeof getOwnerForAction>>>;

const GENERIC = "Something went wrong. Please try again.";
const FK_VIOLATION = "23503";

function done<T extends object = object>(extra?: T): ActionResult<T> {
  revalidatePath("/admin", "layout");
  return { ok: true, ...(extra as T) };
}

function invalid(error: z.ZodError): ActionResult<never> {
  const fieldErrors = collectFieldErrors(error);
  return fail(Object.values(fieldErrors)[0] ?? GENERIC, fieldErrors);
}

// Moves one id up or down in an ordered list. Null when it cannot move.
function reorder(ids: string[], id: string, direction: "up" | "down"): string[] | null {
  const from = ids.indexOf(id);
  const to = direction === "up" ? from - 1 : from + 1;
  if (from === -1 || to < 0 || to >= ids.length) return null;
  const next = [...ids];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

async function removeStoredImage(owner: Owner, url: string | null | undefined) {
  const path = storagePathFromUrl(url, getPublicEnv().NEXT_PUBLIC_SUPABASE_URL, owner.restaurantId);
  if (!path) return;
  // Best effort: a leftover file is harmless.
  await owner.supabase.storage.from(MENU_IMAGES_BUCKET).remove([path]);
}

// ---------------------------------------------------------------- categories

export async function createCategory(input: unknown): Promise<ActionResult> {
  const owner = await getOwnerForAction();
  if (!owner) return fail(SESSION_ERROR);
  const parsed = createCategorySchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const { data: last } = await owner.supabase
    .from("categories")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { error } = await owner.supabase.from("categories").insert({
    restaurant_id: owner.restaurantId,
    name: parsed.data.name,
    sort_order: (last?.sort_order ?? -1) + 1,
  });
  if (error) return fail("We could not add that category. Please try again.");
  return done();
}

export async function renameCategory(input: unknown): Promise<ActionResult> {
  const owner = await getOwnerForAction();
  if (!owner) return fail(SESSION_ERROR);
  const parsed = renameCategorySchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const { error } = await owner.supabase
    .from("categories")
    .update({ name: parsed.data.name })
    .eq("id", parsed.data.id);
  if (error) return fail("We could not rename that category. Please try again.");
  return done();
}

export async function setCategoryActive(input: unknown): Promise<ActionResult> {
  const owner = await getOwnerForAction();
  if (!owner) return fail(SESSION_ERROR);
  const parsed = categoryActiveSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const { error } = await owner.supabase
    .from("categories")
    .update({ is_active: parsed.data.is_active })
    .eq("id", parsed.data.id);
  if (error) return fail("We could not update that category. Please try again.");
  return done();
}

export async function moveCategory(input: unknown): Promise<ActionResult> {
  const owner = await getOwnerForAction();
  if (!owner) return fail(SESSION_ERROR);
  const parsed = moveSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const { data: rows } = await owner.supabase
    .from("categories")
    .select("id")
    .order("sort_order")
    .order("created_at");
  const next = reorder((rows ?? []).map((row) => row.id), parsed.data.id, parsed.data.direction);
  if (!next) return done();

  const results = await Promise.all(
    next.map((id, index) => owner.supabase.from("categories").update({ sort_order: index }).eq("id", id)),
  );
  if (results.some((result) => result.error)) return fail("We could not reorder the categories. Please try again.");
  return done();
}

export async function deleteCategory(input: unknown): Promise<ActionResult> {
  const owner = await getOwnerForAction();
  if (!owner) return fail(SESSION_ERROR);
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const { data: category } = await owner.supabase
    .from("categories")
    .select("name")
    .eq("id", parsed.data.id)
    .maybeSingle();
  if (!category) return fail("That category no longer exists. Please refresh the page.");

  const { count } = await owner.supabase
    .from("menu_items")
    .select("id", { count: "exact", head: true })
    .eq("category_id", parsed.data.id);
  if (count) {
    return fail(
      `"${category.name}" still has ${count} ${count === 1 ? "item" : "items"}, so it cannot be deleted. ` +
        "Move or delete its items first, or hide the category instead.",
    );
  }

  const { error } = await owner.supabase.from("categories").delete().eq("id", parsed.data.id);
  if (error) {
    return fail(
      error.code === FK_VIOLATION
        ? `"${category.name}" still has items, so it cannot be deleted. Hide the category instead.`
        : "We could not delete that category. Please try again.",
    );
  }
  return done();
}

// ---------------------------------------------------------------- menu items

export async function saveMenuItem(input: unknown): Promise<ActionResult> {
  const owner = await getOwnerForAction();
  if (!owner) return fail(SESSION_ERROR);
  const parsed = menuItemSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { id, ...fields } = parsed.data;

  const supabaseUrl = getPublicEnv().NEXT_PUBLIC_SUPABASE_URL;
  if (fields.image_url && !isOwnImageUrl(fields.image_url, supabaseUrl, owner.restaurantId)) {
    return fail("That photo is not valid. Please upload it again.", { image_url: "Please upload the photo again." });
  }

  const nextSortOrder = async () => {
    const { data: last } = await owner.supabase
      .from("menu_items")
      .select("sort_order")
      .eq("category_id", fields.category_id)
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    return (last?.sort_order ?? -1) + 1;
  };

  if (!id) {
    const { error } = await owner.supabase.from("menu_items").insert({
      ...fields,
      restaurant_id: owner.restaurantId,
      sort_order: await nextSortOrder(),
    });
    if (error) return fail("We could not add that item. Please try again.");
    return done();
  }

  const { data: existing } = await owner.supabase
    .from("menu_items")
    .select("category_id, image_url")
    .eq("id", id)
    .maybeSingle();
  if (!existing) return fail("That item no longer exists. Please refresh the page.");

  const moved = existing.category_id !== fields.category_id;
  const { error } = await owner.supabase
    .from("menu_items")
    .update({ ...fields, ...(moved ? { sort_order: await nextSortOrder() } : {}) })
    .eq("id", id);
  if (error) return fail("We could not save that item. Please try again.");

  if (existing.image_url && existing.image_url !== fields.image_url) {
    await removeStoredImage(owner, existing.image_url);
  }
  return done();
}

export async function setItemAvailable(input: unknown): Promise<ActionResult> {
  const owner = await getOwnerForAction();
  if (!owner) return fail(SESSION_ERROR);
  const parsed = itemAvailableSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const { error } = await owner.supabase
    .from("menu_items")
    .update({ is_available: parsed.data.is_available })
    .eq("id", parsed.data.id);
  if (error) return fail("We could not update that item. Please try again.");
  return done();
}

export async function moveMenuItem(input: unknown): Promise<ActionResult> {
  const owner = await getOwnerForAction();
  if (!owner) return fail(SESSION_ERROR);
  const parsed = moveSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const { data: item } = await owner.supabase
    .from("menu_items")
    .select("category_id")
    .eq("id", parsed.data.id)
    .maybeSingle();
  if (!item) return fail("That item no longer exists. Please refresh the page.");

  const { data: rows } = await owner.supabase
    .from("menu_items")
    .select("id")
    .eq("category_id", item.category_id)
    .order("sort_order")
    .order("created_at");
  const next = reorder((rows ?? []).map((row) => row.id), parsed.data.id, parsed.data.direction);
  if (!next) return done();

  const results = await Promise.all(
    next.map((id, index) => owner.supabase.from("menu_items").update({ sort_order: index }).eq("id", id)),
  );
  if (results.some((result) => result.error)) return fail("We could not reorder the items. Please try again.");
  return done();
}

export async function deleteMenuItem(input: unknown): Promise<ActionResult> {
  const owner = await getOwnerForAction();
  if (!owner) return fail(SESSION_ERROR);
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const { data: item } = await owner.supabase
    .from("menu_items")
    .select("image_url")
    .eq("id", parsed.data.id)
    .maybeSingle();

  // Past orders keep their own name and price snapshots, so deleting is safe.
  const { error } = await owner.supabase.from("menu_items").delete().eq("id", parsed.data.id);
  if (error) return fail("We could not delete that item. Please try again.");

  await removeStoredImage(owner, item?.image_url);
  return done();
}
