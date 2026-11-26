"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartColumn, LayoutDashboard, Printer, QrCode, Settings, UtensilsCrossed } from "lucide-react";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/insights", label: "Insights", icon: ChartColumn },
  { href: "/admin/menu", label: "Menu", icon: UtensilsCrossed },
  { href: "/admin/tables", label: "Tables", icon: QrCode },
  { href: "/admin/tables/print", label: "Print QR", icon: Printer },
  { href: "/admin/settings", label: "Settings", icon: Settings },
] as const;

// `insightsEnabled`: the Insights link only shows while the switch is on.
export function AdminNav({ onNavigate, insightsEnabled }: { onNavigate?: () => void; insightsEnabled: boolean }) {
  const pathname = usePathname();
  const links = insightsEnabled ? LINKS : LINKS.filter((link) => link.href !== "/admin/insights");

  return (
    <nav aria-label="Admin" className="flex flex-col gap-1">
      {links.map(({ href, label, icon: Icon }) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              active
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Icon className="size-4.5" aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
