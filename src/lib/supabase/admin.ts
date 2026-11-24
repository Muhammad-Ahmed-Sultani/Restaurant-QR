import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getPublicEnv, getServerEnv } from "@/lib/env";

// Service-role client. Bypasses RLS. Use ONLY from server code (route
// handlers, server actions). Never import this from a client component.
// Validates env when called, not on import.
export function createAdminClient() {
  const publicEnv = getPublicEnv();
  const serverEnv = getServerEnv();
  return createClient(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    serverEnv.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}
