"use server";

import { revalidatePath } from "next/cache";
import { fail, type ActionResult } from "@/lib/action-result";
import { getOwnerForAction, SESSION_ERROR } from "@/lib/admin-context";
import { collectFieldErrors, saveSettingsSchema } from "@/lib/admin-schemas";
import { getPublicEnv } from "@/lib/env";
import { parseSettings } from "@/lib/settings";
import { isOwnImageUrl, MENU_IMAGES_BUCKET, storagePathFromUrl } from "@/lib/storage";

export async function saveSettings(input: unknown): Promise<ActionResult> {
  const owner = await getOwnerForAction();
  if (!owner) return fail(SESSION_ERROR);

  const parsed = saveSettingsSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors = collectFieldErrors(parsed.error);
    return fail(Object.values(fieldErrors)[0] ?? "Please check the highlighted fields.", fieldErrors);
  }
  const { branding, settings } = parsed.data;

  const supabaseUrl = getPublicEnv().NEXT_PUBLIC_SUPABASE_URL;
  if (branding.logo_url && !isOwnImageUrl(branding.logo_url, supabaseUrl, owner.restaurantId)) {
    return fail("That logo is not valid. Please upload it again.", {
      "branding.logo_url": "Please upload the logo again.",
    });
  }

  const { data: current } = await owner.supabase
    .from("restaurants")
    .select("logo_url, settings")
    .eq("id", owner.restaurantId)
    .maybeSingle();
  if (!current) return fail("We could not load your restaurant. Please refresh the page.");

  // Reserved switch: not editable yet, keep whatever is stored. Then fill any
  // missing keys from the defaults so the stored object is always complete.
  const stored = parseSettings(current.settings);
  const fullSettings = parseSettings({ ...settings, kitchen_screen_enabled: stored.kitchen_screen_enabled });

  const { error } = await owner.supabase
    .from("restaurants")
    .update({
      name: branding.name,
      logo_url: branding.logo_url,
      primary_color: branding.primary_color,
      currency_symbol: branding.currency_symbol,
      settings: fullSettings,
    })
    .eq("id", owner.restaurantId);
  if (error) return fail("We could not save your settings. Please try again.");

  // Delete the previous logo file when it was replaced or removed.
  if (current.logo_url && current.logo_url !== branding.logo_url) {
    const path = storagePathFromUrl(current.logo_url, supabaseUrl, owner.restaurantId);
    if (path) await owner.supabase.storage.from(MENU_IMAGES_BUCKET).remove([path]);
  }

  revalidatePath("/admin", "layout");
  return { ok: true };
}
