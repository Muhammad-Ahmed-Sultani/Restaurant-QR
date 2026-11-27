"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { LayoutDashboard, LogOut, ScanBarcode, Sun, Volume2, VolumeX, WifiOff } from "lucide-react";
import { logout } from "@/app/login/actions";
import { BrandMark } from "@/components/admin/brand-mark";
import type { BrandView } from "@/brands/types";
import type { CounterRestaurant } from "@/lib/counter/types";
import type { StaffRole } from "@/lib/staff-roles";
import { cn } from "@/lib/utils";
import { CounterButton } from "./bits";
import type { AudioStatus } from "./use-alarm-sound";
import type { Connection } from "./use-counter-state";

export type LinkState = "live" | "connecting" | "reconnecting" | "offline";

const LINK_TEXT: Record<LinkState, string> = {
  live: "Live",
  connecting: "Connecting",
  reconnecting: "Reconnecting",
  offline: "Offline",
};

export function linkState(online: boolean, connection: Connection, fetchFailed: boolean): LinkState {
  if (!online) return "offline";
  if (connection === "live" && !fetchFailed) return "live";
  return connection === "connecting" && !fetchFailed ? "connecting" : "reconnecting";
}

export type Attention = "new" | "late" | "service" | "chat";

const CHIP: Record<Attention, { one: string; many: string; on: string }> = {
  new: { one: "New", many: "New", on: "bg-(--new) text-white" },
  late: { one: "Late", many: "Late", on: "bg-(--late) text-white" },
  service: { one: "Request", many: "Requests", on: "bg-(--service) text-(--service-ink)" },
  chat: { one: "Message", many: "Messages", on: "bg-(--ink) text-white" },
};

// The header: who and where, what needs attention (counts that jump to their
// list), connection, sound. Fixed height; nothing in it changes size.
export function CounterHeader({
  restaurant,
  logo,
  staff,
  link,
  counts,
  ringing,
  onJump,
  soundOn,
  audio,
  onToggleSound,
  awake,
  onFindBill,
}: {
  restaurant: CounterRestaurant;
  logo: BrandView["logo"];
  staff: { name: string; role: StaffRole };
  link: LinkState;
  counts: Record<Attention, number>;
  ringing: ReadonlySet<Attention>;
  onJump: (what: Attention) => void;
  soundOn: boolean;
  audio: AudioStatus;
  onToggleSound: () => void;
  awake: boolean;
  /** K-12: open Find bill (a barcode scan opens it too). */
  onFindBill: () => void;
}) {
  const chips = Object.keys(CHIP) as Attention[];
  return (
    <header className="relative flex h-16 shrink-0 items-center gap-3 border-b border-(--line) bg-(--surface) px-3 sm:gap-4 sm:px-5">
      {/* The restaurant's colour, as identity only. */}
      <span className="absolute inset-x-0 top-0 h-[3px] bg-primary" aria-hidden />
      <div className="flex min-w-0 items-center gap-3">
        <BrandMark name={restaurant.name} logo={logo} className="size-10" />
        <div className="hidden min-w-0 sm:block">
          <p className="truncate text-[17px] leading-tight font-semibold">{restaurant.name}</p>
          <p className="flex items-center gap-1.5 text-[13px] text-(--ink-soft)">
            <span
              className={cn(
                "size-2 rounded-full",
                link === "live" && "bg-(--ok)",
                (link === "connecting" || link === "reconnecting") && "animate-pulse bg-(--service)",
                link === "offline" && "bg-(--late)",
              )}
              aria-hidden
            />
            <span role="status">{LINK_TEXT[link]}</span>
            {awake && (
              <span className="hidden items-center gap-1 xl:inline-flex" title="This screen will not go to sleep">
                <span aria-hidden>·</span>
                <Sun className="size-3.5" aria-hidden />
                Screen stays on
              </span>
            )}
          </p>
        </div>
      </div>

      <nav aria-label="Needs attention" className="mx-auto flex items-center gap-1.5 sm:gap-2">
        {chips.map((kind) => {
          const n = counts[kind];
          const chip = CHIP[kind];
          return (
            <button
              key={kind}
              type="button"
              onClick={() => onJump(kind)}
              className={cn(
                "flex h-11 cursor-pointer items-center gap-2 rounded-xl px-2.5 text-[15px] font-semibold outline-none transition-colors focus-visible:ring-3 focus-visible:ring-(--new)/45 sm:px-3",
                n > 0 ? chip.on : "bg-(--board) text-(--ink-faint) hover:text-(--ink-soft)",
                n > 0 && ringing.has(kind) && "counter-chip-ring",
              )}
            >
              <span className="font-counter-tight text-[1.45rem] leading-none font-bold">{n}</span>
              <span className={cn(kind === "chat" && "hidden md:inline", "max-sm:hidden")}>{n === 1 ? chip.one : chip.many}</span>
            </button>
          );
        })}
      </nav>

      <div className="flex items-center gap-1.5">
        <CounterButton variant="ghost" className="h-11 px-3 text-[15px]" onClick={onFindBill} aria-label="Find bill">
          <ScanBarcode aria-hidden />
          <span className="hidden lg:inline">Find bill</span>
        </CounterButton>
        <CounterButton
          variant="ghost"
          className={cn("h-11 px-3 text-[15px]", (!soundOn || audio === "blocked") && "text-(--late) hover:text-(--late)")}
          onClick={onToggleSound}
          aria-pressed={soundOn}
          aria-label={soundOn ? "Sound is on. Turn sound off" : "Sound is off. Turn sound on"}
        >
          {soundOn && audio !== "blocked" ? <Volume2 aria-hidden /> : <VolumeX aria-hidden />}
          <span className="hidden lg:inline">{soundOn ? (audio === "blocked" ? "Sound blocked" : "Sound on") : "Sound off"}</span>
        </CounterButton>
        {staff.role === "owner" && (
          <Link
            href="/admin"
            className="inline-flex h-11 items-center gap-2 rounded-xl px-3 text-[15px] font-semibold text-(--ink-soft) outline-none hover:bg-(--board) hover:text-(--ink) focus-visible:ring-3 focus-visible:ring-(--new)/45"
          >
            <LayoutDashboard className="size-5" aria-hidden />
            <span className="hidden lg:inline">Admin</span>
          </Link>
        )}
        <form action={logout}>
          <CounterButton type="submit" variant="ghost" className="h-11 px-3 text-[15px]" aria-label={`Log out ${staff.name}`} title={`${staff.name} (${staff.role})`}>
            <LogOut aria-hidden />
            <span className="hidden lg:inline">Log out</span>
          </CounterButton>
        </form>
      </div>
    </header>
  );
}

function Bar({ tone, icon, children, action }: { tone: "warn" | "offline" | "soft"; icon: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <div
      role="alert"
      className={cn(
        "flex min-h-14 shrink-0 items-center gap-3 px-4 py-2.5 text-[17px] font-semibold sm:px-5",
        tone === "warn" && "bg-(--ink) text-white",
        tone === "offline" && "bg-(--late) text-white",
        tone === "soft" && "bg-(--service-tint) text-(--service-ink)",
      )}
    >
      <span className="shrink-0 [&_svg]:size-6">{icon}</span>
      <p className="min-w-0 flex-1 leading-snug">{children}</p>
      {action}
    </div>
  );
}

// Warnings that sit between the header and the board. Sound off and blocked
// sound are impossible to miss and say exactly what is waiting.
export function AlertBars({
  started,
  soundOn,
  audio,
  waiting,
  link,
  fetchFailed,
  onSoundOn,
}: {
  started: boolean;
  soundOn: boolean;
  audio: AudioStatus;
  /** "3 new orders, 1 late order", or "" when nothing waits. */
  waiting: string;
  link: LinkState;
  fetchFailed: boolean;
  onSoundOn: () => void;
}) {
  const turnOn = (
    <CounterButton className="h-10 bg-(--service) px-4 text-base text-(--service-ink) hover:bg-(--service)/90" onClick={onSoundOn}>
      <Volume2 aria-hidden />
      Turn sound on
    </CounterButton>
  );
  return (
    <>
      {link === "offline" ? (
        <Bar tone="offline" icon={<WifiOff aria-hidden />}>
          You are offline. New orders will not appear until the connection is back. This page reconnects by itself.
        </Bar>
      ) : link === "reconnecting" ? (
        <Bar tone="soft" icon={<WifiOff aria-hidden />}>
          {fetchFailed
            ? "Cannot reach the server. Retrying every 10 seconds; what is shown may be out of date."
            : "Live updates are reconnecting. Orders are still checked every 10 seconds."}
        </Bar>
      ) : null}
      {started && !soundOn ? (
        <Bar tone="warn" icon={<VolumeX className="counter-blink text-(--service)" aria-hidden />} action={turnOn}>
          Sound is off.{" "}
          {waiting ? (
            <span className="text-(--service)">Waiting without sound: {waiting}.</span>
          ) : (
            <span className="font-medium text-white/80">You will not hear new orders, late orders or requests.</span>
          )}
        </Bar>
      ) : started && audio === "blocked" ? (
        <Bar tone="warn" icon={<VolumeX className="counter-blink text-(--service)" aria-hidden />} action={turnOn}>
          The browser is blocking sound, so the alarms are silent.
          {waiting && <span className="text-(--service)"> Waiting: {waiting}.</span>}
        </Bar>
      ) : started && audio === "unsupported" ? (
        <Bar tone="warn" icon={<VolumeX aria-hidden />}>
          This browser cannot play the alarms. Use a current Chrome or Edge on this computer.
        </Bar>
      ) : null}
    </>
  );
}
