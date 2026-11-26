import Link from "next/link";
import { ArrowRight, ChartColumn, Printer, QrCode, Settings, Tags, UtensilsCrossed, type LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { getAdminContext } from "@/lib/admin-context";
import { parseSettings } from "@/lib/settings";

export default async function AdminDashboardPage() {
  const { supabase, restaurant, staff } = await getAdminContext();

  const count = async (table: "categories" | "menu_items" | "tables") => {
    const { count: total } = await supabase.from(table).select("id", { count: "exact", head: true });
    return total ?? 0;
  };
  const [categories, items, tables] = await Promise.all([count("categories"), count("menu_items"), count("tables")]);

  const stats: { label: string; value: number; href: string; icon: LucideIcon }[] = [
    { label: "Categories", value: categories, href: "/admin/menu", icon: Tags },
    { label: "Menu items", value: items, href: "/admin/menu", icon: UtensilsCrossed },
    { label: "Tables", value: tables, href: "/admin/tables", icon: QrCode },
  ];

  const links: { title: string; description: string; href: string; icon: LucideIcon }[] = [
    ...(parseSettings(restaurant.settings).insights_enabled
      ? [{ title: "See your sales", description: "Best sellers, busy times and every bill.", href: "/admin/insights", icon: ChartColumn }]
      : []),
    { title: "Edit the menu", description: "Categories, items, prices and photos.", href: "/admin/menu", icon: UtensilsCrossed },
    { title: "Manage tables", description: "Add tables and regenerate QR codes.", href: "/admin/tables", icon: QrCode },
    { title: "Print QR sheet", description: "A4 sheet with one card per table.", href: "/admin/tables/print", icon: Printer },
    { title: "Settings", description: "Branding and feature switches.", href: "/admin/settings", icon: Settings },
  ];

  return (
    <div className="space-y-8">
      <PageHeader
        title={`Welcome back, ${staff.displayName}`}
        description={`Everything you need to run ${restaurant.name}'s QR ordering.`}
      />

      <section aria-label="Overview" className="grid gap-4 sm:grid-cols-3">
        {stats.map(({ label, value, href, icon: Icon }) => (
          <Link key={label} href={href} className="rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <Card className="h-full transition-shadow hover:shadow-md">
              <CardContent className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm text-muted-foreground">{label}</p>
                  <p className="mt-1 text-3xl font-semibold tabular-nums">{value}</p>
                </div>
                <div className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Icon className="size-5" aria-hidden />
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </section>

      <section aria-labelledby="quick-links" className="space-y-3">
        <h2 id="quick-links" className="text-sm font-medium text-muted-foreground">
          Quick links
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {links.map(({ title, description, href, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="group flex min-h-16 items-center gap-4 rounded-xl border bg-card p-4 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted">
                <Icon className="size-5" aria-hidden />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{title}</p>
                <p className="text-sm text-muted-foreground">{description}</p>
              </div>
              <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
