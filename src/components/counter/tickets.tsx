"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Check, Clock3, Plus, X } from "lucide-react";
import { ADD_TIME_PRESETS, formatClock, formatSince, isOverdue, parseMinutes, remainingMs } from "@/lib/counter-board";
import type { CounterOrder } from "@/lib/counter/types";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ClockTime, CounterButton, DoneOverlay, ItemLine, ItemList, OrderNote, TableTile, plural } from "./bits";
import { ConfirmAction } from "./dialogs";

const MINUTE = 60_000;
// After the choices replace the buttons, ignore taps for a moment: a double
// tap on "Accept" must not also pick the time that appeared under the finger.
const REVEAL_GUARD_MS = 350;
// A new order waiting this long gets its waiting time in red.
const SLOW_ACCEPT_MIN = 5;

type Common = {
  order: CounterOrder;
  now: number;
  symbol: string;
  /** Text of the action in progress for this order ("Accepting…"), or null. */
  pending: string | null;
  /** The order's alarm is ringing. */
  alarm: boolean;
  /** The order just left this list: show this text over it (placeholder). */
  done: string | null;
};

const itemCount = (order: CounterOrder) => order.items.reduce((n, i) => n + i.quantity, 0);

function Card({
  table,
  tone,
  alarm,
  label,
  done,
  children,
  ...props
}: {
  table: string;
  tone: "new" | "cooking" | "late";
  alarm: "new" | "late" | null;
  label: string;
  done: string | null;
  children: ReactNode;
} & React.HTMLAttributes<HTMLElement>) {
  return (
    <article
      data-alarm={alarm && !done ? alarm : undefined}
      aria-label={label}
      className="relative flex overflow-hidden rounded-2xl bg-(--surface) shadow-[0_1px_2px_rgb(23_32_44/0.06),0_4px_14px_-8px_rgb(23_32_44/0.18)]"
      inert={done ? true : undefined}
      {...props}
    >
      <TableTile label={table} tone={tone} />
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-3">{children}</div>
      {done && <DoneOverlay text={done} />}
    </article>
  );
}

// The row of choices (wait time or extra time) that replaces the buttons.
function useChoices() {
  const [mode, setMode] = useState<"idle" | "choose" | "other">("idle");
  const openedAt = useRef(0);
  const open = () => {
    openedAt.current = Date.now();
    setMode("choose");
  };
  const guarded = (fn: () => void) => () => {
    if (Date.now() - openedAt.current >= REVEAL_GUARD_MS) fn();
  };
  return { mode, setMode, open, guarded };
}

function OtherMinutes({ verb, onSubmit, onBack }: { verb: string; onSubmit: (minutes: number) => void; onBack: () => void }) {
  const [text, setText] = useState("");
  const minutes = parseMinutes(text);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (minutes !== null) onSubmit(minutes);
  }
  return (
    <form onSubmit={submit} className="flex gap-2">
      <label className="min-w-0 flex-1">
        <span className="sr-only">Minutes, from 1 to 240</span>
        <input
          autoFocus
          inputMode="numeric"
          enterKeyHint="done"
          placeholder="Minutes (1–240)"
          value={text}
          onChange={(e) => setText(e.target.value.replace(/[^\d]/g, "").slice(0, 3))}
          aria-invalid={text !== "" && minutes === null ? true : undefined}
          className="font-counter-tight h-12 w-full rounded-xl border-2 border-(--line-strong) bg-(--surface) px-3 text-xl font-semibold outline-none placeholder:font-sans placeholder:text-base placeholder:font-normal placeholder:text-(--ink-faint) focus-visible:border-(--ink) aria-invalid:border-(--late)"
        />
      </label>
      <CounterButton type="submit" disabled={minutes === null}>
        {verb}
        {minutes !== null && ` ${minutes} min`}
      </CounterButton>
      <CounterButton variant="ghost" className="px-3" onClick={onBack} aria-label="Back">
        <X aria-hidden />
      </CounterButton>
    </form>
  );
}

// K-03, K-04: a new order. Accept turns the buttons into the wait times (one
// tap accepts) and Other. Reject asks first.
export function NewOrderCard({
  order,
  now,
  symbol,
  pending,
  alarm,
  done,
  presets,
  onAccept,
  onReject,
}: Common & { presets: number[]; onAccept: (minutes: number) => void; onReject: () => void }) {
  const choices = useChoices();
  const [confirmReject, setConfirmReject] = useState(false);
  const waited = Math.floor((now - Date.parse(order.created_at)) / MINUTE);

  let actions: ReactNode;
  if (pending) {
    actions = <CounterButton className="w-full" pending pendingLabel={pending} />;
  } else if (choices.mode === "other") {
    actions = <OtherMinutes verb="Accept" onSubmit={onAccept} onBack={() => choices.setMode("choose")} />;
  } else if (choices.mode === "choose") {
    actions = (
      <div className="flex gap-1.5" role="group" aria-label="Ready in how many minutes?">
        {presets.map((minutes) => (
          <CounterButton
            key={minutes}
            variant="chip"
            className="font-counter-tight flex-1 px-1 text-lg"
            onClick={choices.guarded(() => onAccept(minutes))}
            aria-label={`Accept, ready in ${minutes} minutes`}
          >
            {minutes} min
          </CounterButton>
        ))}
        <CounterButton variant="chip" className="flex-1 px-2" onClick={choices.guarded(() => choices.setMode("other"))}>
          Other
        </CounterButton>
        <CounterButton variant="ghost" className="px-2.5" onClick={() => choices.setMode("idle")} aria-label="Back">
          <X aria-hidden />
        </CounterButton>
      </div>
    );
  } else {
    actions = (
      <div className="flex gap-2">
        <CounterButton className="flex-1" onClick={choices.open}>
          <Check aria-hidden />
          Accept
        </CounterButton>
        <CounterButton variant="outline" onClick={() => setConfirmReject(true)}>
          Reject
        </CounterButton>
      </div>
    );
  }

  return (
    <Card table={order.table_label} tone="new" alarm={alarm ? "new" : null} label={`New order, Table ${order.table_label}`} done={done} aria-busy={pending ? true : undefined}>
      <div className="flex items-baseline justify-between gap-3">
        <span
          className={cn(
            "flex items-center gap-1.5 text-[15px] font-medium",
            waited >= SLOW_ACCEPT_MIN ? "font-semibold text-(--late)" : "text-(--ink-soft)",
          )}
        >
          <Clock3 className="size-4" aria-hidden />
          {waited < 1 ? "Just now" : `Waiting ${formatSince(order.created_at, now)}`}
        </span>
        <span className="font-counter-tight text-2xl font-bold">{formatPrice(symbol, order.total)}</span>
      </div>
      <ItemList items={order.items} />
      {order.note && <OrderNote note={order.note} />}
      <div className="mt-auto pt-0.5">{actions}</div>
      <ConfirmAction
        open={confirmReject}
        onOpenChange={setConfirmReject}
        title={`Reject table ${order.table_label}'s order?`}
        description={`${plural(itemCount(order), "item")}, ${formatPrice(symbol, order.total)}. The customer will see that the order could not be taken.`}
        keepLabel="Keep order"
        confirmLabel="Reject order"
        onConfirm={() => {
          setConfirmReject(false);
          onReject();
        }}
      />
    </Card>
  );
}

// K-05: an accepted order with its live countdown. Late = red, rings, and
// shows how late it is. Served is the one main button; time can be added.
export function CookingCard({
  order,
  now,
  symbol,
  pending,
  alarm,
  done,
  onServe,
  onAddTime,
  onCancel,
}: Common & { onServe: () => void; onAddTime: (minutes: number) => void; onCancel: () => void }) {
  const choices = useChoices();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const late = isOverdue(order, now);
  const left = remainingMs(order, now);
  const accepted = order.accepted_at ? Date.parse(order.accepted_at) : NaN;
  const total = order.ready_at ? Date.parse(order.ready_at) - accepted : NaN;
  const progress = total > 0 ? Math.min(1, Math.max(0, (now - accepted) / total)) : 1;

  let actions: ReactNode;
  if (pending) {
    actions = <CounterButton className="w-full" pending pendingLabel={pending} />;
  } else if (choices.mode === "other") {
    actions = (
      <OtherMinutes
        verb="Add"
        onSubmit={(minutes) => {
          choices.setMode("idle");
          onAddTime(minutes);
        }}
        onBack={() => choices.setMode("choose")}
      />
    );
  } else if (choices.mode === "choose") {
    actions = (
      <div className="flex gap-1.5" role="group" aria-label="Add how many minutes?">
        {ADD_TIME_PRESETS.map((minutes) => (
          <CounterButton
            key={minutes}
            variant="chip"
            className="font-counter-tight flex-1 px-1 text-lg"
            onClick={choices.guarded(() => {
              choices.setMode("idle");
              onAddTime(minutes);
            })}
            aria-label={`Add ${minutes} minutes`}
          >
            +{minutes}
          </CounterButton>
        ))}
        <CounterButton variant="chip" className="flex-1 px-2" onClick={choices.guarded(() => choices.setMode("other"))}>
          Other
        </CounterButton>
        <CounterButton variant="ghost" className="px-2.5" onClick={() => choices.setMode("idle")} aria-label="Back">
          <X aria-hidden />
        </CounterButton>
      </div>
    );
  } else {
    actions = (
      <div className="flex gap-2">
        <CounterButton className="flex-1" onClick={onServe}>
          <Check aria-hidden />
          Served
        </CounterButton>
        <CounterButton variant="outline" className="px-3.5" onClick={choices.open} disabled={!order.ready_at}>
          <Plus aria-hidden />
          Time
        </CounterButton>
        <CounterButton variant="ghost" className="px-3" onClick={() => setConfirmCancel(true)} aria-label="Cancel order">
          <X aria-hidden />
        </CounterButton>
      </div>
    );
  }

  return (
    <Card
      table={order.table_label}
      tone={late ? "late" : "cooking"}
      alarm={alarm ? "late" : null}
      label={`Table ${order.table_label}, ${late ? "late" : "in progress"}`}
      done={done}
      data-late={late || undefined}
      aria-busy={pending ? true : undefined}
    >
      <div className="flex items-start justify-between gap-3">
        <p className={cn("font-counter-tight leading-none", late && "text-(--late)")} aria-live="off">
          {Number.isNaN(left) ? (
            <span className="text-2xl font-bold">Accepted</span>
          ) : (
            <>
              <span className="text-[2.35rem] font-bold">{formatClock(left)}</span>
              <span className={cn("ml-1.5 text-lg font-semibold", !late && "text-(--ink-soft)")}>{late ? "late" : "left"}</span>
            </>
          )}
        </p>
        <div className="shrink-0 text-right leading-tight">
          {order.ready_at && (
            <p className="text-[14px] text-(--ink-soft)">
              Ready <ClockTime iso={order.ready_at} />
            </p>
          )}
          <p className="font-counter-tight text-xl font-bold">{formatPrice(symbol, order.total)}</p>
        </div>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-(--board)" aria-hidden>
        <div
          className={cn("h-full rounded-full transition-[width] duration-1000 ease-linear", late ? "bg-(--late)" : "bg-(--cooking)")}
          style={{ width: `${progress * 100}%` }}
        />
      </div>
      <ItemLine items={order.items} />
      {order.note && <OrderNote note={order.note} compact />}
      <div className="mt-auto pt-0.5">{actions}</div>
      <ConfirmAction
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title={`Cancel table ${order.table_label}'s order?`}
        description={`${plural(itemCount(order), "item")}, ${formatPrice(symbol, order.total)}. It is removed from the bill and the customer sees it as cancelled.`}
        keepLabel="Keep order"
        confirmLabel="Cancel order"
        onConfirm={() => {
          setConfirmCancel(false);
          onCancel();
        }}
      />
    </Card>
  );
}
