"use client";

import { ArrowLeft, MessagesSquare, SendHorizontal } from "lucide-react";
import { useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { formatSince } from "@/lib/counter-board";
import type { CounterMessage } from "@/lib/counter/types";
import { MESSAGE_MAX, type ChatThread } from "@/lib/service-board";
import { cn } from "@/lib/utils";
import { ClockTime, EmptyState } from "./bits";

export type Thread = ChatThread<CounterMessage>;

// K-08: one thread per open table that has messages, newest activity first.
// Selecting a thread shows it with a reply box; the parent marks it read only
// while it is actually on screen.
export function ChatInbox({
  threads,
  selected,
  now,
  sending,
  onSelect,
  onBack,
  onReply,
}: {
  threads: Thread[];
  selected: Thread | null;
  now: number;
  sending: boolean;
  onSelect: (visitId: string) => void;
  onBack: () => void;
  onReply: (visitId: string, body: string) => Promise<boolean>;
}) {
  if (selected) {
    return <ThreadView key={selected.visit_id} thread={selected} sending={sending} onBack={onBack} onReply={onReply} />;
  }
  if (threads.length === 0) {
    return (
      <EmptyState icon={<MessagesSquare />} title="No messages">
        When a table writes, the chat appears here with a sound.
      </EmptyState>
    );
  }
  return (
    <ul className="space-y-2.5" aria-label="Chats">
      {threads.map((thread) => {
        const last = thread.messages[thread.messages.length - 1];
        return (
          <li key={thread.visit_id}>
            <button
              type="button"
              onClick={() => onSelect(thread.visit_id)}
              className={cn(
                "flex w-full items-center gap-3 rounded-xl bg-(--ticket) p-3.5 text-left shadow-[0_1px_0_var(--rail-deep)] outline-none transition-colors hover:bg-white/70 focus-visible:ring-3 focus-visible:ring-primary",
                thread.unread > 0 && "ring-2 ring-primary",
              )}
            >
              <span className="font-counter-tight w-14 shrink-0 text-center text-3xl leading-none font-bold">
                {thread.table_label}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className={cn("truncate text-base", thread.unread > 0 ? "font-bold" : "font-medium")}>
                    Table {thread.table_label}
                  </span>
                  <span className="shrink-0 text-sm text-(--ink-soft)">{formatSince(thread.last_at, now)}</span>
                </span>
                <span className="mt-0.5 block truncate text-base text-(--ink-soft)">
                  {last.sender === "staff" ? "You: " : ""}
                  {last.body}
                </span>
              </span>
              {thread.unread > 0 && (
                <span className="font-counter-tight grid h-7 min-w-7 shrink-0 place-items-center rounded-full bg-primary px-2 text-lg font-bold text-primary-foreground">
                  {thread.unread}
                  <span className="sr-only"> unread</span>
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function ThreadView({
  thread,
  sending,
  onBack,
  onReply,
}: {
  thread: Thread;
  sending: boolean;
  onBack: () => void;
  onReply: (visitId: string, body: string) => Promise<boolean>;
}) {
  const [text, setText] = useState("");
  const list = useRef<HTMLOListElement>(null);
  const trimmed = text.trim();
  const tooLong = trimmed.length > MESSAGE_MAX;

  // Newest message in view on open and whenever one arrives.
  useLayoutEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [thread.messages.length]);

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (sending || !trimmed || tooLong) return;
    // The text stays until the server has it, so a failed reply can be resent.
    if (await onReply(thread.visit_id, trimmed)) setText("");
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit();
    }
  }

  return (
    <section
      aria-label={`Chat with table ${thread.table_label}`}
      className="flex max-h-[calc(100dvh-14rem)] min-h-[22rem] flex-col overflow-hidden rounded-xl bg-(--ticket) shadow-[0_1px_0_var(--rail-deep),0_6px_18px_-10px_rgb(26_34_48/0.35)]"
    >
      <header className="flex items-center gap-2 border-b border-(--rule) px-2 py-2">
        <Button variant="ghost" className="h-11 gap-1.5 px-2.5 text-base" onClick={onBack}>
          <ArrowLeft className="size-5" aria-hidden />
          All chats
        </Button>
        <h3 className="font-counter-tight ml-auto pr-2 text-3xl leading-none font-bold">{thread.table_label}</h3>
      </header>

      <ol ref={list} className="flex flex-1 flex-col gap-2.5 overflow-y-auto px-3 py-3" aria-label="Messages" aria-live="polite">
        {thread.messages.map((message) => {
          const staff = message.sender === "staff";
          return (
            <li key={message.id} className={cn("flex max-w-[85%] flex-col gap-0.5", staff ? "items-end self-end" : "items-start self-start")}>
              <p
                className={cn(
                  "rounded-2xl px-3.5 py-2 text-base leading-snug break-words whitespace-pre-wrap",
                  staff ? "rounded-br-md bg-(--ink) text-white" : "rounded-bl-md bg-(--rail) text-(--ink)",
                )}
              >
                {message.body}
              </p>
              <p className="px-1 text-xs text-(--ink-soft)">
                <span className="font-semibold">{staff ? "Staff" : `Table ${thread.table_label}`}</span>
                {" · "}
                <ClockTime iso={message.created_at} />
              </p>
            </li>
          );
        })}
      </ol>

      <form onSubmit={submit} className="flex items-end gap-2 border-t border-(--rule) p-2.5">
        <label htmlFor={`reply-${thread.visit_id}`} className="sr-only">
          Reply to table {thread.table_label}
        </label>
        <textarea
          id={`reply-${thread.visit_id}`}
          rows={1}
          value={text}
          autoFocus
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Reply… (Enter sends)"
          aria-invalid={tooLong || undefined}
          className="max-h-28 min-h-12 flex-1 resize-none rounded-lg border-2 border-(--rail-deep) bg-white px-3 py-2.5 text-base leading-snug outline-none field-sizing-content focus-visible:border-primary aria-invalid:border-(--late)"
        />
        <Button type="submit" className="h-12 gap-1.5 px-4 text-base font-semibold" disabled={sending || !trimmed || tooLong}>
          <SendHorizontal className="size-5" aria-hidden />
          Send
        </Button>
      </form>
      {tooLong && (
        <p className="px-3 pb-2 text-sm font-medium text-(--late)">
          {trimmed.length - MESSAGE_MAX} characters too many (at most {MESSAGE_MAX}).
        </p>
      )}
    </section>
  );
}
