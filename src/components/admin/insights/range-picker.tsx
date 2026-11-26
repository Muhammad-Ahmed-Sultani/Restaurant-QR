"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_RANGE_DAYS, PRESETS, rangeLength, type DateRange, type Preset } from "@/lib/insights";
import { useInsightsNav } from "./insights-shell";

// One-tap date filters plus a custom range (two date boxes and "Show").
export function RangePicker({ preset, range, today }: { preset: Preset; range: DateRange; today: string }) {
  const { navigate, pending } = useInsightsNav();
  const [customOpen, setCustomOpen] = useState(preset === "custom");
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const [error, setError] = useState<string | null>(null);

  function choose(value: Preset) {
    setError(null);
    if (value === "custom") {
      setCustomOpen(true);
      return;
    }
    setCustomOpen(false);
    // Chart grouping goes back to the default for the new range.
    navigate({ range: value === "today" ? null : value, from: null, to: null, group: null });
  }

  function showCustom(event: React.FormEvent) {
    event.preventDefault();
    if (!from || !to) return setError("Choose both dates.");
    if (from > to) return setError("The first date must be before the second.");
    if (to > today) return setError("Choose dates up to today.");
    if (rangeLength({ from, to }) > MAX_RANGE_DAYS) return setError("Choose at most five years.");
    setError(null);
    navigate({ range: "custom", from, to, group: null });
  }

  const active = customOpen ? "custom" : preset;

  return (
    <div className="space-y-3">
      <div role="group" aria-label="Dates to show" className="flex flex-wrap items-center gap-2">
        {PRESETS.map(({ value, label }) => (
          <Button
            key={value}
            type="button"
            variant={active === value ? "default" : "outline"}
            aria-pressed={active === value}
            className="h-11 px-4"
            onClick={() => choose(value)}
          >
            {label}
          </Button>
        ))}
        {pending && (
          <span className="flex items-center gap-1.5 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Updating
          </span>
        )}
      </div>

      {customOpen && (
        <form onSubmit={showCustom} className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="range-from">From</Label>
            <Input
              id="range-from"
              type="date"
              value={from}
              max={today}
              onChange={(event) => setFrom(event.target.value)}
              className="h-11 w-44"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="range-to">To</Label>
            <Input
              id="range-to"
              type="date"
              value={to}
              max={today}
              onChange={(event) => setTo(event.target.value)}
              className="h-11 w-44"
            />
          </div>
          <Button type="submit" className="h-11 px-5">
            Show
          </Button>
          {error && (
            <p role="alert" className="w-full text-sm text-destructive">
              {error}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
