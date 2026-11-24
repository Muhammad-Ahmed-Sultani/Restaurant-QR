"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { homeForRole, isStaffRole } from "@/lib/staff-roles";

export type LoginState = { error: string | null; email: string };

const credentialsSchema = z.object({
  email: z.email(),
  password: z.string().min(1),
});

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const parsed = credentialsSchema.safeParse({ email, password: formData.get("password") });
  if (!parsed.success) return { error: "Enter your email and password.", email };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) return { error: "Wrong email or password.", email };

  const { data: staff } = await supabase
    .from("staff")
    .select("role")
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (!staff || !isStaffRole(staff.role)) {
    await supabase.auth.signOut();
    return { error: "This account has no staff access.", email };
  }

  redirect(homeForRole(staff.role));
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
