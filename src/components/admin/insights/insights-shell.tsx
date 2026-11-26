"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useTransition, type ReactNode } from "react";
import { cn } from "@/lib/utils";

// Every filter on the Insights page lives in the URL, so a view can be
// bookmarked or shared and the server renders it. Controls call navigate();
// while the new view loads, the old one stays on screen, slightly faded.

type Patch = Record<string, string | null>;
type Nav = { navigate: (patch: Patch) => void; pending: boolean };

const NavContext = createContext<Nav | null>(null);

export function useInsightsNav(): Nav {
  const nav = useContext(NavContext);
  if (!nav) throw new Error("useInsightsNav must be used inside <InsightsShell>.");
  return nav;
}

export function InsightsShell({ search, children }: { search: string; children: ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  // A patch sets (or with null removes) params. Any change other than paging
  // goes back to page 1.
  function navigate(patch: Patch) {
    const params = new URLSearchParams(search);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === "") params.delete(key);
      else params.set(key, value);
    }
    if (!("page" in patch)) params.delete("page");
    const next = params.toString();
    startTransition(() => router.push(`/admin/insights${next ? `?${next}` : ""}`, { scroll: false }));
  }

  return (
    <NavContext.Provider value={{ navigate, pending }}>
      <div aria-busy={pending || undefined} className={cn("transition-opacity", pending && "opacity-60")}>
        {children}
      </div>
    </NavContext.Provider>
  );
}
