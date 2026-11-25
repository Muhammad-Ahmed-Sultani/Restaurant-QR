import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque } from "next/font/google";
import type { ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";

// Display face for the customer menu: restaurant name, sections, dishes, prices.
const display = Bricolage_Grotesque({
  variable: "--font-diner-display",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Menu",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // Android: the keyboard shrinks the page, so the chat input stays above it.
  interactiveWidget: "resizes-content",
  themeColor: "#f4f4f1",
};

export default function CustomerLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`${display.variable} diner flex min-h-dvh flex-1 flex-col bg-(--diner-page) text-(--diner-ink)`}>
      {children}
      <Toaster theme="light" position="top-center" richColors offset={16} mobileOffset={16} />
    </div>
  );
}
