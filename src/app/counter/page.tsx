import { Suspense } from "react";
import { brandView } from "@/brands";
import { CounterApp } from "@/components/counter/counter-app";
import { requireStaff } from "@/lib/auth";
import { loadCounterState } from "@/lib/counter/operations";
import { createClient } from "@/lib/supabase/server";

// Counter dashboard (SRS K-01 ... K-06, K-09, K-10). The first view is
// rendered on the server with the staff session; the browser then keeps it
// live (Realtime + polling). src/proxy.ts already sends visitors without a
// counter/owner session to /login; requireStaff checks again here.
export default function CounterPage() {
  return (
    <Suspense fallback={<CounterSkeleton />}>
      <CounterEntry />
    </Suspense>
  );
}

async function CounterEntry() {
  const staff = await requireStaff(["owner", "counter"]);
  const supabase = await createClient();
  const state = await loadCounterState(supabase, staff.restaurant.id, new Date());
  return (
    <CounterApp
      initial={state}
      staff={{ name: staff.displayName, role: staff.role }}
      brand={brandView(state.restaurant.slug)}
    />
  );
}

function CounterSkeleton() {
  return (
    <div className="flex h-dvh flex-col" aria-busy aria-label="Loading the counter">
      <div className="h-16 border-b border-(--line) bg-(--surface)" />
      <div className="grid flex-1 gap-4 p-4 xl:grid-cols-[1fr_1fr_0.82fr]">
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-3">
            <div className="h-8 w-40 animate-pulse rounded-lg bg-(--line)" />
            <div className="h-40 animate-pulse rounded-2xl bg-(--surface)/80" />
            <div className="h-40 animate-pulse rounded-2xl bg-(--surface)/60" />
          </div>
        ))}
      </div>
    </div>
  );
}
