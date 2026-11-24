"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-result";
import { getOwnerForAction, SESSION_ERROR } from "@/lib/admin-context";
import { collectFieldErrors, createTableSchema, idSchema, tableActiveSchema } from "@/lib/admin-schemas";
import { generateQrToken } from "@/lib/tokens";

const GENERIC = "Something went wrong. Please try again.";
const UNIQUE_VIOLATION = "23505";
const FK_VIOLATION = "23503";

function done(): ActionResult {
  revalidatePath("/admin", "layout");
  return { ok: true };
}

function invalid(error: z.ZodError): ActionResult<never> {
  const fieldErrors = collectFieldErrors(error);
  return fail(Object.values(fieldErrors)[0] ?? GENERIC, fieldErrors);
}

export async function createTable(input: unknown): Promise<ActionResult> {
  const owner = await getOwnerForAction();
  if (!owner) return fail(SESSION_ERROR);
  const parsed = createTableSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { label } = parsed.data;

  // A clash on the random token is practically impossible; retry just in case.
  for (let attempt = 0; attempt < 3; attempt++) {
    const { error } = await owner.supabase.from("tables").insert({
      restaurant_id: owner.restaurantId,
      label,
      qr_token: generateQrToken(),
    });
    if (!error) return done();
    if (error.code !== UNIQUE_VIOLATION) break;
    if (error.message.includes("label")) {
      const message = `A table called "${label}" already exists. Choose a different label.`;
      return fail(message, { label: message });
    }
  }
  return fail("We could not add that table. Please try again.");
}

export async function setTableActive(input: unknown): Promise<ActionResult> {
  const owner = await getOwnerForAction();
  if (!owner) return fail(SESSION_ERROR);
  const parsed = tableActiveSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const { error } = await owner.supabase
    .from("tables")
    .update({ is_active: parsed.data.is_active })
    .eq("id", parsed.data.id);
  if (error) return fail("We could not update that table. Please try again.");
  return done();
}

export async function regenerateTableToken(input: unknown): Promise<ActionResult> {
  const owner = await getOwnerForAction();
  if (!owner) return fail(SESSION_ERROR);
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await owner.supabase
      .from("tables")
      .update({ qr_token: generateQrToken() })
      .eq("id", parsed.data.id)
      .select("id");
    if (!error) {
      if (!data || data.length === 0) return fail("That table no longer exists. Please refresh the page.");
      return done();
    }
    if (error.code !== UNIQUE_VIOLATION) break;
  }
  return fail("We could not regenerate that QR code. Please try again.");
}

export async function deleteTable(input: unknown): Promise<ActionResult> {
  const owner = await getOwnerForAction();
  if (!owner) return fail(SESSION_ERROR);
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const hasHistory =
    "This table has visit history, so it cannot be deleted. Deactivate it instead to take it out of use.";

  const { count } = await owner.supabase
    .from("visits")
    .select("id", { count: "exact", head: true })
    .eq("table_id", parsed.data.id);
  if (count) return fail(hasHistory);

  const { error } = await owner.supabase.from("tables").delete().eq("id", parsed.data.id);
  if (error) return fail(error.code === FK_VIOLATION ? hasHistory : "We could not delete that table. Please try again.");
  return done();
}
