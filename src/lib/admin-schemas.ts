import { z } from "zod";
import { LINK_ERROR, LINK_KINDS, isWebLink, type LinkKind } from "@/lib/bill";
import { canonicalTimeZone, isValidTimeZone } from "@/lib/insights";
import { settingsSchema } from "@/lib/settings";

// Validation shared by the admin server actions. Messages are written for owners.

const id = z.uuid("Something went wrong. Please refresh the page.");

export const categoryNameSchema = z
  .string()
  .trim()
  .min(1, "Enter a category name.")
  .max(60, "Keep the name under 60 characters.");

export const createCategorySchema = z.object({ name: categoryNameSchema });
export const renameCategorySchema = z.object({ id, name: categoryNameSchema });
export const categoryActiveSchema = z.object({ id, is_active: z.boolean() });
export const moveSchema = z.object({ id, direction: z.enum(["up", "down"]) });
export const idSchema = z.object({ id });

export const menuItemSchema = z.object({
  id: id.optional(),
  category_id: z.uuid("Choose a category."),
  name: z.string().trim().min(1, "Enter an item name.").max(100, "Keep the name under 100 characters."),
  description: z
    .string()
    .trim()
    .max(500, "Keep the description under 500 characters.")
    .transform((value) => (value === "" ? null : value)),
  price: z
    .string()
    .trim()
    .regex(/^\d{1,8}(\.\d{1,2})?$/, "Enter a price like 12 or 12.50.")
    .transform(Number),
  image_url: z.string().max(1000).nullable(),
});
export type MenuItemInput = z.input<typeof menuItemSchema>;

export const itemAvailableSchema = z.object({ id, is_available: z.boolean() });

export const tableLabelSchema = z
  .string()
  .trim()
  .min(1, "Enter a table label, for example T7.")
  .max(20, "Keep the label under 20 characters.");
export const createTableSchema = z.object({ label: tableLabelSchema });
export const tableActiveSchema = z.object({ id, is_active: z.boolean() });

// Settings form: the shared switch schema plus the stricter limits owners get.
const presetNumber = z
  .number({ error: "Wait times must be whole numbers." })
  .int("Wait times must be whole numbers.")
  .min(1, "Wait times must be between 1 and 240 minutes.")
  .max(240, "Wait times must be between 1 and 240 minutes.");

// A review/social link: empty (no button) or a full http(s) address.
const linkFormSchema = z.object({
  url: z
    .string()
    .trim()
    .max(500, "Keep the link under 500 characters.")
    .refine((value) => value === "" || isWebLink(value), LINK_ERROR),
  enabled: z.boolean(),
});

export const settingsFormSchema = settingsSchema.extend({
  wait_time_presets: z
    .array(presetNumber)
    .min(1, "Add at least one wait time.")
    .refine((values) => new Set(values).size === values.length, "Each wait time can only appear once."),
  overdue_grace_minutes: z
    .number({ error: "Enter a whole number of minutes." })
    .int("Enter a whole number of minutes.")
    .min(0, "Enter a number between 0 and 120.")
    .max(120, "Enter a number between 0 and 120."),
  payment_note: z.string().trim().max(120, "Keep the payment note under 120 characters."),
  timezone: z
    .string()
    .refine(isValidTimeZone, "Choose a time zone from the list.")
    .transform(canonicalTimeZone),
  business_day_start_hour: z
    .number({ error: "Choose the hour your business day starts." })
    .int("Choose the hour your business day starts.")
    .min(0, "Choose the hour your business day starts.")
    .max(23, "Choose the hour your business day starts."),
  address: z.string().trim().max(200, "Keep the address under 200 characters."),
  phone: z.string().trim().max(40, "Keep the phone number under 40 characters."),
  links: z.object(Object.fromEntries(LINK_KINDS.map((kind) => [kind, linkFormSchema])) as Record<LinkKind, typeof linkFormSchema>),
});

export const saveSettingsSchema = z.object({
  branding: z.object({
    name: z.string().trim().min(1, "Enter the restaurant name.").max(80, "Keep the name under 80 characters."),
    currency_symbol: z
      .string()
      .trim()
      .min(1, "Enter a currency symbol, for example $ or Rs.")
      .max(6, "Keep the symbol to 6 characters or fewer."),
  }),
  settings: settingsFormSchema,
});
export type SaveSettingsInput = z.input<typeof saveSettingsSchema>;

// First message per field. Keys are "name" for flat inputs and "branding.name" /
// "settings.payment_note" for the settings form; links are one level deeper
// ("settings.links.instagram").
export function collectFieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const nested = issue.path[0] === "branding" || issue.path[0] === "settings";
    const depth = nested ? (issue.path[1] === "links" ? 3 : 2) : 1;
    const key = issue.path.slice(0, depth).join(".");
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}
