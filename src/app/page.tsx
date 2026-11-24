import Link from "next/link";

const routes = [
  { href: "/t/demo-token", label: "Customer app (/t/[token])", phase: "Phase 3" },
  { href: "/login", label: "Staff login", phase: "Phase 1" },
  { href: "/counter", label: "Counter dashboard", phase: "Phase 4" },
  { href: "/admin", label: "Admin", phase: "Phase 2" },
  { href: "/admin/menu", label: "Admin: Menu", phase: "Phase 2" },
  { href: "/admin/tables", label: "Admin: Tables", phase: "Phase 2" },
  { href: "/admin/tables/print", label: "Admin: Print QR sheet", phase: "Phase 2" },
  { href: "/admin/settings", label: "Admin: Settings", phase: "Phase 2" },
  { href: "/api/health", label: "Health check (API)", phase: "Phase 0" },
];

export default function DevIndexPage() {
  return (
    <main className="mx-auto max-w-xl p-8">
      <h1 className="text-2xl font-semibold">Developer index</h1>
      <p className="mt-2 text-muted-foreground">
        Phase 0 shell. Every route below is a placeholder.
      </p>
      <ul className="mt-6 space-y-2">
        {routes.map((r) => (
          <li key={r.href}>
            <Link href={r.href} className="underline underline-offset-4">
              {r.label}
            </Link>{" "}
            <span className="text-sm text-muted-foreground">
              {r.href} · {r.phase}
            </span>
          </li>
        ))}
      </ul>
    </main>
  );
}
