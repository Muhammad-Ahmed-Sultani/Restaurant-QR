import { createBrowserClient } from "@supabase/ssr";
import { getPublicEnv } from "@/lib/env";

// Browser Supabase client (anon key). Validates env when called, not on import.
export function createClient() {
  const env = getPublicEnv();
  return createBrowserClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}
