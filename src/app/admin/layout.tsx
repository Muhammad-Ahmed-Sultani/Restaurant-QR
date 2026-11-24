import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { AdminFrame, AdminFrameFallback } from "@/components/admin/admin-frame";
import { Toaster } from "@/components/ui/sonner";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Suspense fallback={<AdminFrameFallback />}>
        <AdminFrame>{children}</AdminFrame>
      </Suspense>
      <Toaster position="top-center" richColors />
    </>
  );
}
