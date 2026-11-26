"use client";

import { useState, type ReactNode } from "react";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { AdminNav } from "@/components/admin/admin-nav";

// Top bar (phones and tablets): brand on the left, menu button on the right.
// `footer` is the signed-in user + logout, rendered on the server.
export function MobileNav({
  brand,
  footer,
  insightsEnabled,
}: {
  brand: ReactNode;
  footer: ReactNode;
  insightsEnabled: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/95 px-4 backdrop-blur lg:hidden print:hidden">
      {brand}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger render={<Button variant="outline" size="icon" className="size-11" />}>
          <Menu aria-hidden />
          <span className="sr-only">Open menu</span>
        </SheetTrigger>
        <SheetContent side="left" className="flex w-72 flex-col gap-4">
          <SheetHeader>
            <SheetTitle>Menu</SheetTitle>
            <SheetDescription className="sr-only">Admin navigation</SheetDescription>
          </SheetHeader>
          <div className="px-4">
            <AdminNav onNavigate={() => setOpen(false)} insightsEnabled={insightsEnabled} />
          </div>
          <div className="mt-auto border-t p-4">{footer}</div>
        </SheetContent>
      </Sheet>
    </header>
  );
}
