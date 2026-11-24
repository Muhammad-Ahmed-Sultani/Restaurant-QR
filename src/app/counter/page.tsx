import { Suspense } from "react";
import { StaffBar, StaffBarFallback } from "@/components/staff-bar";

export default function CounterDashboardPage() {
  return (
    <main className="p-8">
      <Suspense fallback={<StaffBarFallback />}>
        <StaffBar allow={["owner", "counter"]} />
      </Suspense>
      <h1 className="mt-6 text-2xl font-semibold">Counter dashboard</h1>
      <p className="mt-2 text-muted-foreground">Placeholder. Built in Phase 4.</p>
    </main>
  );
}
