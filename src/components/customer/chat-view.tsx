"use client";

import { MessageCircle, SendHorizontal } from "lucide-react";
import { useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { cn } from "cn";
import type { ChatMessage } from "@/lib/customer/types";
import { MESSAGE_MAX } from "@/lib/service-board";

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

// C-10: the table's chat with the restaurant, oldest message first. Messages
// from any phone at the table are "You"; replies carry the restaurant's name.
export function ChatView({
  messages,
  failed,
  restaurantName,
  tableLabel,
}: {
  messages: ChatMessage[] | null;
  failed: boolean;
  restaurantName: string;
  tableLabel: string;
}) {
  return (
    <div className="px-4 pt-6">
      <h1 className="font-display text-[1.75rem] leading-tight font-semibold tracking-tight">Chat with us</h1>
      <p className="mt-1 text-sm text-(--diner-muted)">Everyone at table {tableLabel} sees this chat.</p>
      {failed && messages && (
        <p role="status" className="mt-3 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
          Connection lost. Showing the last update; retrying…
        </p>
      )}

      {messages === null ? (
        <div className="mt-6 space-y-3" aria-busy="true" aria-label="Loading the chat">
          <div className="h-12 w-3/5 animate-pulse rounded-2xl bg-black/[0.06]" />
          <div className="ml-auto h-12 w-1/2 animate-pulse rounded-2xl bg-black/[0.06]" />
        </div>
      ) : messages.length === 0 ? (
        <div className="flex flex-col items-center px-6 pt-14 pb-6 text-center">
          <div className="grid size-16 place-items-center rounded-2xl bg-(--brand-soft) text-(--brand)">
            <MessageCircle className="size-7" aria-hidden />
          </div>
          <p className="font-display mt-5 text-xl font-semibold tracking-tight">Ask us anything</p>
          <p className="mt-2 max-w-[17rem] text-(--diner-muted)">
            Allergies, a high chair, more napkins: send a message and the staff reply here.
          </p>
        </div>
      ) : (
        <ol className="mt-5 flex flex-col gap-3 pb-2" aria-label="Messages" aria-live="polite">
          {messages.map((message) => {
            const mine = message.sender === "customer";
            return (
              <li key={message.id} className={cn("flex max-w-[82%] flex-col gap-1", mine ? "items-end self-end" : "items-start self-start")}>
                <p
                  className={cn(
                    "rounded-2xl px-3.5 py-2.5 text-[0.9375rem] leading-snug break-words whitespace-pre-wrap",
                    mine
                      ? "rounded-br-md bg-(--brand) text-(--brand-fg)"
                      : "rounded-bl-md border border-(--diner-rule) bg-(--diner-card) text-(--diner-ink) shadow-sm",
                  )}
                >
                  {message.body}
                </p>
                <p className="px-1 text-xs text-(--diner-muted)">
                  <span className="font-semibold text-(--diner-ink)/80">{mine ? "You" : restaurantName}</span>
                  {" · "}
                  <time dateTime={message.created_at}>{time(message.created_at)}</time>
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

// The input bar, rendered in the fixed bottom stack above the tabs. Enter
// sends (Shift+Enter is a new line). The text is cleared only after the
// server has the message; on error it stays so the customer can tap again.
// The draft lives in the parent, so it survives switching tabs.
export function ChatComposer({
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
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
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
    <form onSubmit={submit} className="border-t border-(--diner-rule) bg-(--diner-card) px-3 pt-2.5 pb-2">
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
          className="min-h-11 flex-1 resize-none rounded-2xl border border-(--diner-rule) bg-(--diner-page) px-3.5 py-2.5 text-base leading-snug outline-none placeholder:text-(--diner-muted) focus-visible:border-(--brand) aria-invalid:border-red-500"
        />
        <button
          type="submit"
          disabled={sending || !trimmed || left < 0}
          // Keep the keyboard open: the button must not take the focus.
          onPointerDown={(e) => e.preventDefault()}
          aria-label={sending ? "Sending" : "Send message"}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-(--brand) text-(--brand-fg) transition active:scale-95 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--brand)"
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
