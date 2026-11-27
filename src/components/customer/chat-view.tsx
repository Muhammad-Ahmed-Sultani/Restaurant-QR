"use client";

import { MessageCircle, SendHorizontal, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { cn } from "cn";
import type { ChatMessage } from "@/lib/customer/types";
import { MESSAGE_MAX } from "@/lib/service-board";
import { Blank, FOCUS_RING, useBrandScope } from "./bits";

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

// C-10 entry point: a floating button at the bottom left, above the dock. The
// left edge is kept free of Add buttons and totals, so it never covers them.
export function ChatButton({ unread, bottom, onOpen }: { unread: number; bottom: number; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      style={{ bottom }}
      aria-label={unread > 0 ? `Chat with the staff, ${unread} unread` : "Chat with the staff"}
      className={cn(
        "animate-in fade-in zoom-in-90 fixed left-[max(1rem,calc(50%-14rem+1rem))] z-30 grid size-[3.75rem] place-items-center rounded-full bg-(--diner-card) text-(--brand-ink) shadow-[0_12px_32px_-12px_rgb(0_0_0/0.5)] ring-1 ring-black/[0.08] transition-transform duration-200 active:scale-95",
        FOCUS_RING,
      )}
    >
      <MessageCircle className="size-7" aria-hidden strokeWidth={2} />
      {unread > 0 && (
        <span
          aria-hidden
          className="animate-in zoom-in-50 absolute -top-1 -right-1 grid h-6 min-w-6 place-items-center rounded-full bg-(--diner-alert) px-1.5 text-xs font-bold text-white tabular-nums ring-[3px] ring-(--diner-page)"
        >
          {unread > 9 ? "9+" : unread}
        </span>
      )}
    </button>
  );
}

// C-10: the table's chat with the restaurant, full screen on top of the page.
// The page underneath keeps its place, so closing returns the diner to exactly
// where they were. Messages from any phone at the table are "You"; replies
// carry the restaurant's name.
export function ChatPanel({
  messages,
  failed,
  restaurantName,
  tableLabel,
  keyboard,
  draft,
  setDraft,
  onSend,
  onClose,
}: {
  messages: ChatMessage[] | null;
  failed: boolean;
  restaurantName: string;
  tableLabel: string;
  keyboard: number;
  draft: string;
  setDraft: (text: string) => void;
  onSend: (body: string) => Promise<string | null | "busy">;
  onClose: () => void;
}) {
  const scope = useBrandScope(
    "animate-in fade-in slide-in-from-bottom-6 fixed inset-x-0 top-0 z-50 mx-auto flex max-w-md flex-col bg-(--diner-page) text-(--diner-ink) duration-300",
  );
  const list = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const count = messages?.length ?? 0;

  // Newest message in view, on open and whenever one arrives.
  useLayoutEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [count, keyboard]);

  // The page behind does not scroll while the chat is open; Escape closes.
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    close.current?.focus({ preventScroll: true });
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="chat-title"
      style={{ ...scope.style, bottom: keyboard }}
      className={scope.className}
    >
      <header className="flex items-center gap-3 border-b border-(--diner-rule) bg-(--diner-card) px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <div className="min-w-0 flex-1">
          <h1 id="chat-title" className="font-display text-[1.375rem] leading-tight font-semibold tracking-tight">
            Chat with the staff
          </h1>
          <p className="mt-0.5 text-sm text-(--diner-muted)">Everyone at table {tableLabel} sees this chat.</p>
        </div>
        <button
          ref={close}
          type="button"
          onClick={onClose}
          aria-label="Close chat"
          className={cn(
            "grid size-11 shrink-0 place-items-center rounded-full bg-(--diner-sunken) transition active:scale-95",
            FOCUS_RING,
          )}
        >
          <X className="size-5" aria-hidden />
        </button>
      </header>

      <div ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5">
        {failed && messages && (
          <p role="status" className="mb-4 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
            Connection lost. Showing the last update; retrying…
          </p>
        )}
        {messages === null ? (
          <div className="space-y-3" aria-busy="true" aria-label="Loading the chat">
            <div className="h-12 w-3/5 animate-pulse rounded-2xl bg-black/[0.06]" />
            <div className="ml-auto h-12 w-1/2 animate-pulse rounded-2xl bg-black/[0.06]" />
          </div>
        ) : messages.length === 0 ? (
          <Blank icon={<MessageCircle aria-hidden />} title="Ask us anything" className="pt-10">
            Allergies, a high chair, more napkins: send a message and the staff reply here.
          </Blank>
        ) : (
          <ol className="flex flex-col gap-3" aria-label="Messages" aria-live="polite">
            {messages.map((message) => {
              const mine = message.sender === "customer";
              return (
                <li
                  key={message.id}
                  className={cn("flex max-w-[84%] flex-col gap-1", mine ? "items-end self-end" : "items-start self-start")}
                >
                  <p
                    className={cn(
                      "rounded-[1.25rem] px-4 py-2.5 text-base leading-snug break-words whitespace-pre-wrap",
                      mine
                        ? "rounded-br-md bg-(--brand) text-(--brand-fg)"
                        : "rounded-bl-md bg-(--diner-card) text-(--diner-ink) shadow-[0_2px_8px_-4px_rgb(0_0_0/0.2)] ring-1 ring-black/[0.05]",
                    )}
                  >
                    {message.body}
                  </p>
                  <p className="px-1 text-xs text-(--diner-muted)">
                    <span className="font-semibold text-(--diner-ink)/80">{mine ? "You" : restaurantName}</span>{" "}
                    <time dateTime={message.created_at}>{time(message.created_at)}</time>
                  </p>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      <ChatComposer text={draft} setText={setDraft} onSend={onSend} />
    </div>,
    document.body,
  );
}

// Enter sends (Shift+Enter is a new line). The text is cleared only after the
// server has the message; on error it stays so the diner can tap again. The
// draft lives in the parent, so it survives closing the chat.
function ChatComposer({
  text,
  setText,
  onSend,
}: {
  text: string;
  setText: (text: string) => void;
  onSend: (body: string) => Promise<string | null | "busy">;
}) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const trimmed = text.trim();
  const left = MESSAGE_MAX - trimmed.length;

  // Grow with the text, up to about four lines.
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [text]);

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (sending || !trimmed || left < 0) return;
    setSending(true);
    setError(null);
    const result = await onSend(trimmed);
    setSending(false);
    if (result === "busy") return;
    if (result) setError(result);
    else setText("");
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit();
    }
  }

  return (
    <form
      onSubmit={submit}
      className="border-t border-(--diner-rule) bg-(--diner-card) px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <div className="flex items-end gap-2">
        <label htmlFor="chat-input" className="sr-only">
          Message to the restaurant
        </label>
        <textarea
          id="chat-input"
          ref={field}
          rows={1}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (error) setError(null);
          }}
          onKeyDown={onKeyDown}
          enterKeyHint="send"
          placeholder="Write a message…"
          aria-invalid={left < 0 || undefined}
          aria-describedby={error ? "chat-error" : undefined}
          className="min-h-12 flex-1 resize-none rounded-3xl border border-(--diner-rule) bg-(--diner-page) px-4 py-3 text-base leading-snug outline-none placeholder:text-(--diner-muted) focus-visible:border-(--brand-ink) aria-invalid:border-red-500"
        />
        <button
          type="submit"
          disabled={sending || !trimmed || left < 0}
          // Keep the keyboard open: the button must not take the focus.
          onPointerDown={(e) => e.preventDefault()}
          aria-label={sending ? "Sending" : "Send message"}
          className={cn(
            "grid size-12 shrink-0 place-items-center rounded-full bg-(--brand) text-(--brand-fg) transition active:scale-95 disabled:opacity-35",
            FOCUS_RING,
          )}
        >
          <SendHorizontal className={cn("size-5", sending && "animate-pulse")} aria-hidden />
        </button>
      </div>
      {(error || left < 100) && (
        <div className="flex gap-3 px-1 pt-1.5 text-xs">
          {error && (
            <p id="chat-error" role="alert" className="flex-1 font-medium text-red-700">
              Not sent. {error}
            </p>
          )}
          {left < 100 && (
            <p className={cn("ml-auto shrink-0 tabular-nums", left < 0 ? "font-semibold text-red-700" : "text-(--diner-muted)")}>
              {left < 0 ? `${-left} too many` : `${left} left`}
            </p>
          )}
        </div>
      )}
    </form>
  );
}
