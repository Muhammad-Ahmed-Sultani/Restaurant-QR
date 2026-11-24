// Service-role and anon clients for CLI scripts (seed, verify:rls). Scripts run
// in Node on the developer machine, never in the browser. The app itself uses
// src/lib/supabase/admin.ts, which is marked server-only.
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { requireEnv } from "./env";

const noSession = { auth: { autoRefreshToken: false, persistSession: false } };

export function createScriptAdminClient() {
  return createClient<Database>(
    requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    noSession,
  );
}

export function createScriptAnonClient() {
  return createClient<Database>(
    requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    noSession,
  );
}

export type ScriptClient = ReturnType<typeof createScriptAdminClient>;

// Finds an auth user by email (the admin API has no lookup by email).
export async function findUserByEmail(admin: ScriptClient, email: string) {
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const user = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (user) return user;
    if (data.users.length < 1000) return null;
  }
}
