import { z } from "zod";
import { isValidTimeZone } from "@/lib/insights";

// Per-restaurant feature switches stored in restaurants.settings (SRS section 6).
// Adding a switch = add a key with a default here. No database migration needed.
export const settingsSchema = z.object({
  chat_enabled: z.boolean().default(true),
  call_waiter_enabled: z.boolean().default(true),
  request_bill_enabled: z.boolean().default(true),
  customer_can_cancel_order: z.boolean().default(false),
  order_notes_enabled: z.boolean().default(true),
  wait_time_presets: z.array(z.number().int().positive()).default(() => [15, 20, 30, 45]),
  overdue_grace_minutes: z.number().int().min(0).default(5),
  payment_note: z.string().default("Pay at your table"),
  // Reserved. Not built in the prototype.
  kitchen_screen_enabled: z.boolean().default(false),
  // Insights (A-06). The database reads the same keys with the same defaults
  // (insights_scope in supabase/migrations/20261127120000_insights.sql).
  timezone: z.string().refine(isValidTimeZone).default("Asia/Karachi"),
  business_day_start_hour: z.number().int().min(0).max(23).default(5),
  insights_enabled: z.boolean().default(true),
});

export type RestaurantSettings = z.infer<typeof settingsSchema>;

// Reads the stored jsonb. Missing keys get their default. An invalid value is
// dropped (so its default applies) instead of breaking every other switch.
export function parseSettings(value: unknown): RestaurantSettings {
  const input =
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};

  const result = settingsSchema.safeParse(input);
  if (result.success) return result.data;

  const invalidKeys = new Set(result.error.issues.map((issue) => issue.path[0]));
  const valid = Object.fromEntries(
    Object.entries(input).filter(([key]) => !invalidKeys.has(key)),
  );
  return settingsSchema.parse(valid);
}
