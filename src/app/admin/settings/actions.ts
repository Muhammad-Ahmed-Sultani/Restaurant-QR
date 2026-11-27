"use server";

import { revalidatePath } from "next/cache";
import { fail, type ActionResult } from "@/lib/action-result";
import { getOwnerForAction, SESSION_ERROR } from "@/lib/admin-context";
import { collectFieldErrors, saveSettingsSchema } from "@/lib/admin-schemas";
import { parseSettings } from "@/lib/settings";

// Name, currency symbol and switches. Logo, colours and fonts are not owner
// settings: they come from the restaurant's brand folder (src/brands).
export async function saveSettings(input: unknown): Promise<ActionResult> {
  const owner = await getOwnerForAction();
  if (!owner) return fail(SESSION_ERROR);

  const parsed = saveSettingsSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors = collectFieldErrors(parsed.error);
    return fail(Object.values(fieldErrors)[0] ?? "Please check the highlighted fields.", fieldErrors);
  }
  const { branding, settings } = parsed.data;

  const { data: current } = await owner.supabase
    .from("restaurants")
    .select("settings")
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
      currency_symbol: branding.currency_symbol,
      settings: fullSettings,
    })
    .eq("id", owner.restaurantId);
  if (error) return fail("We could not save your settings. Please try again.");

  revalidatePath("/admin", "layout");
  return { ok: true };
}
