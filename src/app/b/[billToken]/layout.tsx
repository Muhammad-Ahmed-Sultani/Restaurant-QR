import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

// Digital bill page (SRS C-13). Neutral base; the brand is applied by the page
// once the bill's restaurant is known. Never indexed: the address is private.
export const metadata: Metadata = {
  title: "Your bill",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f3f3f1",
};

export default function BillLayout({ children }: { children: ReactNode }) {
  return <div className="diner flex min-h-dvh flex-1 flex-col bg-(--diner-page) text-(--diner-ink)">{children}</div>;
}
