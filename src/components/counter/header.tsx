"use client";

import Link from "next/link";
import { LayoutDashboard, LogOut, Sun, Volume2, VolumeX } from "lucide-react";
import { logout } from "@/app/login/actions";
import { BrandMark } from "@/components/admin/brand-mark";
import { Button } from "@/components/ui/button";
import type { BrandView } from "@/brands/types";
import type { CounterRestaurant } from "@/lib/counter/types";
import type { StaffRole } from "@/lib/staff-roles";
import { cn } from "@/lib/utils";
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

export function CounterHeader({
  restaurant,
  logo,
  staff,
  link,
  muted,
  onToggleMute,
  awake,
}: {
  restaurant: CounterRestaurant;
  logo: BrandView["logo"];
  staff: { name: string; role: StaffRole };
  link: LinkState;
  muted: boolean;
  onToggleMute: () => void;
  awake: boolean;
}) {
  return (
    <header className="flex items-center gap-3 border-b border-(--rail-deep) bg-(--ticket) px-4 py-3 sm:gap-4 sm:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <BrandMark name={restaurant.name} logo={logo} className="size-11" />
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold leading-tight">{restaurant.name}</p>
          <p className="text-sm text-(--ink-soft)">Counter</p>
        </div>
      </div>

      <div
        role="status"
        className={cn(
          "ml-1 flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold",
          link === "live" && "bg-(--live)/10 text-(--live)",
          (link === "connecting" || link === "reconnecting") && "bg-amber-100 text-amber-900",
          link === "offline" && "bg-(--late) text-white",
        )}
      >
        <span
          className={cn(
            "size-2.5 rounded-full",
            link === "live" && "bg-(--live)",
            (link === "connecting" || link === "reconnecting") && "animate-pulse bg-amber-500",
            link === "offline" && "bg-white",
          )}
          aria-hidden
        />
        {LINK_TEXT[link]}
      </div>
      {awake && (
        <span className="hidden items-center gap-1.5 text-sm text-(--ink-soft) lg:flex" title="This screen will not go to sleep">
          <Sun className="size-4" aria-hidden />
          Screen stays on
        </span>
      )}

      <div className="ml-auto flex items-center gap-2">
        <Button
          variant="outline"
          className="h-11 gap-2 px-3 text-base"
          onClick={onToggleMute}
          aria-pressed={muted}
          aria-label={muted ? "Sound is off. Turn sound on" : "Sound is on. Turn sound off"}
        >
          {muted ? <VolumeX className="size-5 text-(--late)" aria-hidden /> : <Volume2 className="size-5" aria-hidden />}
          <span className="hidden md:inline">{muted ? "Sound off" : "Sound on"}</span>
        </Button>
        {staff.role === "owner" && (
          <Button variant="ghost" className="h-11 gap-2 px-3 text-base" render={<Link href="/admin" />} nativeButton={false}>
            <LayoutDashboard className="size-5" aria-hidden />
            <span className="hidden md:inline">Admin</span>
          </Button>
        )}
        <div className="hidden min-w-0 border-l border-(--rule) pl-3 text-right lg:block">
          <p className="truncate text-base font-medium leading-tight">{staff.name}</p>
          <p className="text-sm capitalize text-(--ink-soft)">{staff.role}</p>
        </div>
        <form action={logout}>
          <Button type="submit" variant="ghost" className="h-11 gap-2 px-3 text-base" aria-label="Log out">
            <LogOut className="size-5" aria-hidden />
            <span className="hidden md:inline">Log out</span>
          </Button>
        </form>
      </div>
    </header>
  );
}

export function ConnectionBanner({ link, fetchFailed }: { link: LinkState; fetchFailed: boolean }) {
  if (link === "live" || link === "connecting") return null;
  const offline = link === "offline";
  return (
    <div
      role="alert"
      className={cn(
        "px-5 py-3 text-center text-base font-semibold",
        offline ? "bg-(--late) text-white" : "bg-amber-100 text-amber-950",
      )}
    >
      {offline
        ? "You are offline. New orders will not appear until the connection is back. This page reconnects by itself."
        : fetchFailed
          ? "Cannot reach the server. Retrying every 10 seconds; the orders shown may be out of date."
          : "Live updates are reconnecting. Orders are still checked every 10 seconds."}
    </div>
  );
}
