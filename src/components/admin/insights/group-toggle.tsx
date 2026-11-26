"use client";

import type { Group } from "@/lib/insights";
import { cn } from "@/lib/utils";
import { useInsightsNav } from "./insights-shell";

const GROUPS: { value: Group; label: string }[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];

// Day / Week / Month for the sales chart.
export function GroupToggle({ group }: { group: Group }) {
  const { navigate } = useInsightsNav();
  return (
    <div role="group" aria-label="Show sales per" className="inline-flex rounded-lg border bg-muted/50 p-0.5">
      {GROUPS.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          aria-pressed={group === value}
          onClick={() => navigate({ group: value, page: new URLSearchParams(window.location.search).get("page") })}
          className={cn(
            "min-h-10 rounded-md px-3.5 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
            group === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
