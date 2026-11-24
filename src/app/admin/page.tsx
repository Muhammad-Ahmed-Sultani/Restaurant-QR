import { Suspense } from "react";
import { StaffBar, StaffBarFallback } from "@/components/staff-bar";

export default function AdminPage() {
  return (
    <main className="p-8">
      <Suspense fallback={<StaffBarFallback />}>
        <StaffBar allow={["owner"]} />
      </Suspense>
      <h1 className="mt-6 text-2xl font-semibold">Admin</h1>
      <p className="mt-2 text-muted-foreground">Placeholder. Built in Phase 2.</p>
    </main>
  );
}
