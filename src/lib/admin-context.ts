import "server-only";
import { cache } from "react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

// For admin pages: the signed-in owner plus their restaurant row. Read through
// the staff client, so RLS decides what is visible. Cached per request.
export const getAdminContext = cache(async () => {
  const staff = await requireStaff(["owner"]);
  const supabase = await createClient();
  const { data: restaurant, error } = await supabase
    .from("restaurants")
    .select("id, name, logo_url, primary_color, currency_symbol, settings")
    .eq("id", staff.restaurant.id)
    .single();
  if (error || !restaurant) throw new Error("Could not load the restaurant.");
  return { staff, supabase, restaurant };
});

// For admin server actions: the owner's client and restaurant id, or null when
// the session is gone or the user is not an owner. Actions are public POST
// endpoints, so every action calls this first.
export async function getOwnerForAction() {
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
  if (!data || data.role !== "owner") return null;
  return { supabase, restaurantId: data.restaurant_id };
}

export const SESSION_ERROR = "Your session has expired. Please log in again.";
