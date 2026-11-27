import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";

// Fonts and colours come from the restaurant's brand (src/brands), applied in
// the page once the table's restaurant is known. This layout only sets the
// neutral base (.diner in globals.css).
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
  themeColor: "#f3f3f1",
};

export default function CustomerLayout({ children }: { children: ReactNode }) {
  return (
    <div className="diner flex min-h-dvh flex-1 flex-col bg-(--diner-page) text-(--diner-ink)">
      {children}
      <Toaster theme="light" position="top-center" richColors offset={16} mobileOffset={16} />
    </div>
  );
}
