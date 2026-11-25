"use client";

import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";

// The Realtime broadcast "refresh" on table:{token} (SRS section 4): an empty
// "refetch now" signal sent after every change at this table (orders, chat,
// requests, counter actions). One subscription per page; the handler reloads
// whatever the page shows. Polling covers a missed or failed broadcast.
export function useTableChannel(token: string, onRefresh: () => void) {
  const handler = useRef(onRefresh);
  useEffect(() => {
    handler.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    let supabase: ReturnType<typeof createClient>;
    try {
      supabase = createClient();
    } catch {
      return; // No Realtime config: polling still works.
    }
    const channel = supabase
      .channel(`table:${token}`)
      .on("broadcast", { event: "refresh" }, () => handler.current())
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [token]);
}
