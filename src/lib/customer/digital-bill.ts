import "server-only";
import { BILL_TOKEN_PATTERN, buildBill, parseBillSnapshot, receiptDateTime, visibleLinks } from "@/lib/bill";
import { parseSettings } from "@/lib/settings";
import { createAdminClient } from "@/lib/supabase/admin";
import type { DigitalBill } from "./types";

// The customer's digital bill (SRS C-13), found by its long random token only
// (never by bill number or table). Service role: the visit is looked up by
// token first, then every read is limited to that visit and its restaurant.
// Returns only what the page shows; null for an unknown or malformed token.
export async function loadDigitalBill(token: string): Promise<DigitalBill | null> {
  if (!BILL_TOKEN_PATTERN.test(token)) return null;
  const admin = createAdminClient();
  const { data: visit, error } = await admin
    .from("visits")
    .select("id, restaurant:restaurants!inner(name, slug, currency_symbol, settings)")
    .eq("bill_token", token)
    .maybeSingle();
  if (error) throw new Error("Could not read the bill.");
  if (!visit) return null;

  const { data, error: snapError } = await admin.rpc("bill_snapshot", { p_visit_id: visit.id });
  if (snapError || !data) throw new Error("Could not read the bill.");
  const snapshot = parseBillSnapshot(data);
  const bill = buildBill(snapshot);
  const settings = parseSettings(visit.restaurant.settings);
  const { date, time } = receiptDateTime(snapshot.bill_printed_at ?? snapshot.opened_at, settings.timezone);

  return {
    restaurant: {
      name: visit.restaurant.name,
      slug: visit.restaurant.slug,
      currency_symbol: visit.restaurant.currency_symbol,
      address: settings.address.trim(),
      phone: settings.phone.trim(),
    },
    ref_no: snapshot.ref_no,
    table_label: snapshot.table_label,
    status: snapshot.status,
    date,
    time,
    lines: bill.lines,
    total: bill.total,
    item_count: bill.itemCount,
    payment_note: settings.payment_note,
    links: visibleLinks(settings.links),
  };
}
