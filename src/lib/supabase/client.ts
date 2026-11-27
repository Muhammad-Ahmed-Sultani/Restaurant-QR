import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/lib/database.types";
import { getPublicEnv } from "@/lib/env";

// Browser Supabase client (anon key). Validates env when called, not on import.
// `realtimeWorker` (counter): the Realtime heartbeat runs in a Web Worker so a
// background tab keeps its live connection.
export function createClient(options: { realtimeWorker?: boolean } = {}) {
  const env = getPublicEnv();
  return createBrowserClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    options.realtimeWorker ? { realtime: { worker: true } } : undefined,
  );
}
