import "server-only";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { homeForRole, isStaffRole, type StaffRole } from "@/lib/staff-roles";

export type StaffSession = {
  userId: string;
  displayName: string;
  role: StaffRole;
  restaurant: { id: string; name: string };
};

// The logged-in staff member, or null. Verifies the user with the Auth server
// (getUser), never trusts the cookie alone (getSession). RLS limits the staff
// and restaurant reads to the user's own rows.
export async function getStaffSession(): Promise<StaffSession | null> {
  // Always request-time: never prerender a session (Cache Components).
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from("staff")
    .select("role, display_name, restaurant:restaurants(id, name)")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!data || !data.restaurant || !isStaffRole(data.role)) return null;

  return {
    userId: user.id,
    displayName: data.display_name,
    role: data.role,
    restaurant: data.restaurant,
  };
}

// Page-level guard (src/proxy.ts does the same check before the page renders).
export async function requireStaff(allowed: StaffRole[]): Promise<StaffSession> {
  const staff = await getStaffSession();
  if (!staff) redirect("/login");
  if (!allowed.includes(staff.role)) redirect(homeForRole(staff.role));
  return staff;
}
