import "server-only";
import { createClient } from "@/lib/supabase/server";
import { parseSettings } from "@/lib/settings";
import { isStaffRole, type StaffRole } from "@/lib/staff-roles";
import { featuresOf } from "./operations";

// For counter server actions and the counter state route: the signed-in staff
// member (counter or owner) with their RLS-bound client and the restaurant's
// current switches, or null when the session is gone.
//
// Speed: the user check (getUser(), verified with the Auth server) and the
// staff read run at the same time instead of one after the other. The staff
// read goes through RLS with the same session (a counter user sees only their
// own row, an owner their restaurant's staff), and only the row whose
// user_id equals the VERIFIED user id is used, so nothing is trusted that
// getUser() did not confirm. The settings come in the same read, so actions
// that honour a switch need no extra round trip.
export async function getCounterStaff() {
  const supabase = await createClient();
  const [auth, staff] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("staff").select("user_id, role, restaurant_id, restaurant:restaurants(settings, name, currency_symbol)"),
  ]);
  const user = auth.data.user;
  if (!user || staff.error) return null;

  const row = staff.data.find((s) => s.user_id === user.id);
  if (!row || !row.restaurant || !isStaffRole(row.role)) return null;
  const role: StaffRole = row.role;
  const settings = parseSettings(row.restaurant.settings);
  return {
    supabase,
    restaurantId: row.restaurant_id,
    role,
    features: featuresOf(settings),
    // Bills (K-11, K-12): name, currency, address, phone and time zone.
    restaurant: { name: row.restaurant.name, currency_symbol: row.restaurant.currency_symbol, settings },
  };
}

export const COUNTER_SESSION_ERROR = "Your session has expired. Please log in again.";
