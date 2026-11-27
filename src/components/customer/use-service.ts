"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ApiError,
  ChatMessage,
  CreateRequestResponse,
  MessagesResponse,
  OpenRequest,
  RequestsResponse,
  SendMessageResponse,
} from "@/lib/customer/types";
import { unreadForCustomer, type RequestType } from "@/lib/service-board";

const POLL_MS = 5_000;
export const NETWORK_ERROR = "Can't reach the restaurant. Check your connection and try again.";

export type ServiceSwitches = { chat: boolean; waiter: boolean; bill: boolean };
type Requests = Record<RequestType, OpenRequest | null>;
const NO_REQUESTS: Requests = { waiter: null, bill: null };

async function readJson<T>(response: Response): Promise<(T & Partial<ApiError>) | null> {
  return (await response.json().catch(() => null)) as (T & Partial<ApiError>) | null;
}

// Live chat (C-10) and waiter/bill requests (C-11) for one table. Same
// approach as useOrders: polling every 5 s while visible, a refetch when the
// page becomes visible or the phone comes back online, and `refresh` for the
// Realtime "refresh" broadcast. A switched-off feature is not fetched.
export function useService(token: string, switches: ServiceSwitches) {
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [requests, setRequests] = useState<Requests>(NO_REQUESTS);
  const [failed, setFailed] = useState(false);
  const [requesting, setRequesting] = useState<RequestType | null>(null);
  const sequence = useRef(0);
  const sendingRef = useRef(false);
  const requestingRef = useRef(false);
  const readingRef = useRef(false);
  const { chat, waiter, bill } = switches;

  const refresh = useCallback(async () => {
    const mine = ++sequence.current;
    const load = async <T,>(path: string): Promise<T> => {
      const response = await fetch(`/api/t/${token}/${path}`, { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      return (await response.json()) as T;
    };
    // Independent: a failed chat fetch (for example right after chat was
    // switched off) must not hold back the requests, and the other way round.
    const [messagesResult, requestsResult] = await Promise.allSettled([
      chat ? load<MessagesResponse>("messages") : null,
      waiter || bill ? load<RequestsResponse>("requests") : null,
    ]);
    if (mine !== sequence.current) return; // a newer request already answered
    if (messagesResult.status === "fulfilled") setMessages(messagesResult.value?.messages ?? []);
    if (requestsResult.status === "fulfilled") setRequests(requestsResult.value?.requests ?? NO_REQUESTS);
    setFailed(messagesResult.status === "rejected" || requestsResult.status === "rejected");
  }, [token, chat, waiter, bill]);

  useEffect(() => {
    if (!chat && !waiter && !bill) return;
    const first = window.setTimeout(() => void refresh(), 0);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
    };
  }, [refresh, chat, waiter, bill]);

  // Sends one message. Returns an error text, or null when it was sent. The
  // caller keeps the typed text on error so it can be sent again; a second
  // call while one is in flight (double tap) does nothing.
  const send = useCallback(
    async (body: string): Promise<string | null | "busy"> => {
      if (sendingRef.current) return "busy";
      sendingRef.current = true;
      try {
        const response = await fetch(`/api/t/${token}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body }),
        });
        const result = await readJson<SendMessageResponse>(response);
        if (!response.ok || !result?.message) return result?.error ?? NETWORK_ERROR;
        const message = result.message;
        setMessages((current) =>
          current?.some((m) => m.id === message.id) ? current : [...(current ?? []), message],
        );
        void refresh();
        return null;
      } catch {
        return NETWORK_ERROR;
      } finally {
        sendingRef.current = false;
      }
    },
    [token, refresh],
  );

  // The chat is on screen: the restaurant's replies are read. Local first, so
  // the badge clears at once; the next fetch confirms.
  const markRead = useCallback(async () => {
    if (readingRef.current) return;
    readingRef.current = true;
    sequence.current++; // a fetch already in flight would bring the badge back
    const at = new Date().toISOString();
    setMessages((current) =>
      current?.map((m) => (m.sender === "staff" && !m.read_by_customer_at ? { ...m, read_by_customer_at: at } : m)) ??
      current,
    );
    try {
      await fetch(`/api/t/${token}/messages/read`, { method: "POST" });
      void refresh();
    } catch {
      // Next poll shows the true state.
    } finally {
      readingRef.current = false;
    }
  }, [token, refresh]);

  // Call Waiter / Request Bill. Returns whether a new request was made, or an
  // error text. The server returns the open one if it already exists.
  const request = useCallback(
    async (type: RequestType): Promise<{ created: boolean } | { error: string } | null> => {
      if (requestingRef.current) return null;
      requestingRef.current = true;
      setRequesting(type);
      try {
        const response = await fetch(`/api/t/${token}/requests`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type }),
        });
        const result = await readJson<CreateRequestResponse>(response);
        if (!response.ok || !result?.request) return { error: result?.error ?? NETWORK_ERROR };
        const open = result.request;
        setRequests((current) => ({ ...current, [type]: open }));
        return { created: result.created };
      } catch {
        return { error: NETWORK_ERROR };
      } finally {
        requestingRef.current = false;
        setRequesting(null);
      }
    },
    [token],
  );

  const unread = messages ? unreadForCustomer(messages) : 0;
  return { messages, requests, failed, unread, requesting, refresh, send, markRead, request };
}
