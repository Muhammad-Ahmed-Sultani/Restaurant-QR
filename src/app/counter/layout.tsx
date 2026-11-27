import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Condensed } from "next/font/google";
import type { ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";

// Barlow: plain, very legible at arm's length. The condensed cut carries the
// big table labels and countdown clocks so they stay large in narrow columns.
const body = Barlow({ variable: "--font-counter", subsets: ["latin"], weight: ["400", "500", "600", "700"] });
const condensed = Barlow_Condensed({
  variable: "--font-counter-condensed",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Counter",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#ffffff" };

export default function CounterLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`${body.variable} ${condensed.variable} counter flex min-h-dvh flex-1 flex-col bg-(--board) text-(--ink)`}>
      {children}
      <Toaster theme="light" position="bottom-center" richColors closeButton toastOptions={{ className: "text-base" }} />
    </div>
  );
}
