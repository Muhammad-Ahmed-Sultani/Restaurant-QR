import type { CSSProperties, ReactNode } from "react";
import { LogOut } from "lucide-react";
import { logout } from "@/app/login/actions";
import { AdminNav } from "@/components/admin/admin-nav";
import { BrandMark } from "@/components/admin/brand-mark";
import { MobileNav } from "@/components/admin/mobile-nav";
import { Button } from "@/components/ui/button";
import { getAdminContext } from "@/lib/admin-context";
import { isHexColor, readableForeground } from "@/lib/color";
import { parseSettings } from "@/lib/settings";

// The admin shell: sidebar on desktop, top bar with a menu on phones. Name,
// logo and colour come from the restaurant row. Reads the session, so it must
// render inside <Suspense> (see layout.tsx).
export async function AdminFrame({ children }: { children: ReactNode }) {
  const { staff, restaurant } = await getAdminContext();
  const { insights_enabled: insightsEnabled } = parseSettings(restaurant.settings);

  // The brand colour drives buttons, active links and focus accents.
  const color = restaurant.primary_color && isHexColor(restaurant.primary_color) ? restaurant.primary_color : null;
  const brandStyle = color
    ? ({
        "--primary": color,
        "--primary-foreground": readableForeground(color),
        "--sidebar-primary": color,
        "--sidebar-primary-foreground": readableForeground(color),
      } as CSSProperties)
    : undefined;

  const brand = (
    <div className="flex min-w-0 items-center gap-3">
      <BrandMark name={restaurant.name} logoUrl={restaurant.logo_url} />
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold leading-tight">{restaurant.name}</p>
        <p className="text-xs text-muted-foreground">Admin panel</p>
      </div>
    </div>
  );

  const userBlock = (
    <div className="space-y-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{staff.displayName}</p>
        <p className="text-xs text-muted-foreground capitalize">{staff.role}</p>
      </div>
      <form action={logout}>
        <Button type="submit" variant="outline" className="h-11 w-full justify-start gap-2">
          <LogOut aria-hidden />
          Log out
        </Button>
      </form>
    </div>
  );

  return (
    <div style={brandStyle} className="min-h-screen bg-muted/30 print:bg-white">
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col gap-6 border-r bg-background p-4 lg:flex print:hidden">
        <div className="px-1 pt-1">{brand}</div>
        <AdminNav insightsEnabled={insightsEnabled} />
        <div className="mt-auto border-t pt-4">{userBlock}</div>
      </aside>
      <MobileNav brand={brand} footer={userBlock} insightsEnabled={insightsEnabled} />
      <main className="lg:pl-64 print:pl-0">
        <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:py-8 print:max-w-none print:p-0">{children}</div>
      </main>
    </div>
  );
}

export function AdminFrameFallback() {
  return (
    <div className="min-h-screen bg-muted/30" aria-busy>
      <aside className="fixed inset-y-0 left-0 hidden w-64 border-r bg-background lg:block" />
      <main className="lg:pl-64">
        <div className="mx-auto max-w-5xl space-y-4 px-4 py-8 sm:px-6">
          <div className="h-8 w-48 animate-pulse rounded-lg bg-muted" />
          <div className="h-40 animate-pulse rounded-xl bg-muted" />
        </div>
      </main>
    </div>
  );
}
