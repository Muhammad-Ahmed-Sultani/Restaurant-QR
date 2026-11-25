import "server-only";
import { createClient } from "@/lib/supabase/server";
import { isStaffRole, type StaffRole } from "@/lib/staff-roles";

// For counter server actions and the counter state route: the signed-in staff
// member (counter or owner) with their RLS-bound client, or null when the
// session is gone. Uses getUser() (verified with the Auth server).
export async function getCounterStaff() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from("staff")
    .select("role, restaurant_id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!data || !isStaffRole(data.role)) return null;
  const role: StaffRole = data.role;
  return { supabase, restaurantId: data.restaurant_id, role };
}

export const COUNTER_SESSION_ERROR = "Your session has expired. Please log in again.";
