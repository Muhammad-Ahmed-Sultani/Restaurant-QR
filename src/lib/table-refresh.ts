import type { SupabaseClient } from "@supabase/supabase-js";

// The Phase 3 "refetch now" signal: an empty Realtime broadcast "refresh" on the
// public channel table:{qr_token}. Every phone at that table refetches through
// the customer API. Used by the customer routes and by the counter actions.
// Failure is not fatal: the customer screen also polls every 5 seconds.
// No "server-only" import so CLI scripts can reuse it.
export async function broadcastTableRefresh(client: SupabaseClient, token: string): Promise<void> {
  try {
    const channel = client.channel(`table:${token}`);
    await channel.httpSend("refresh", {});
    await client.removeChannel(channel);
  } catch (error) {
    console.warn("Realtime broadcast failed:", error instanceof Error ? error.message : error);
  }
}
