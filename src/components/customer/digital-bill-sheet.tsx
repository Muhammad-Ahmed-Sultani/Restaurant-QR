"use client";

import { useContext, useEffect, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { DigitalBillView } from "@/components/bill/digital-bill";
import type { BillRef, DigitalBill } from "@/lib/customer/types";
import { BrandContext, PrimaryButton } from "./bits";
import { DinerSheet } from "./diner-sheet";

type Loaded = { key: string; bill: DigitalBill } | { key: string; error: string };

// C-13: the digital bill over the ordering page. Closing it changes nothing
// else on the page (cart, typed chat message and scroll position stay).
// Loaded when opened, and again after a reprint (new printed_at).
export function DigitalBillSheet({
  open,
  onOpenChange,
  bill,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bill: BillRef | null;
}) {
  const brand = useContext(BrandContext);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [attempt, setAttempt] = useState(0);
  const loadKey = bill ? `${bill.token}:${bill.printed_at}:${attempt}` : null;

  useEffect(() => {
    if (!open || !bill || !loadKey) return;
    let cancelled = false;
    fetch(`/api/b/${bill.token}`, { cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json().catch(() => null)) as (DigitalBill & { error?: string }) | null;
        if (cancelled) return;
        if (response.ok && body && !body.error) setLoaded({ key: loadKey, bill: body });
        else setLoaded({ key: loadKey, error: body?.error ?? "The bill could not be loaded." });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ key: loadKey, error: "Check your connection, then try again." });
      });
    return () => {
      cancelled = true;
    };
  }, [open, bill, loadKey]);

  // Keep the last bill on screen while a newer copy loads.
  const shown = loaded && "bill" in loaded && bill && loaded.key.startsWith(`${bill.token}:`) ? loaded.bill : null;
  const failed = loaded && loaded.key === loadKey && "error" in loaded ? loaded.error : null;

  return (
    <DinerSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Your bill"
      description={bill ? `Bill B-${bill.ref_no}` : undefined}
    >
      <div className="-mx-5 min-h-[50dvh] bg-(--diner-page) px-4 pt-4 pb-[max(2rem,env(safe-area-inset-bottom))]">
        {shown ? (
          <DigitalBillView bill={shown} logo={brand?.logo ?? null} />
        ) : failed ? (
          <div className="flex flex-col items-center gap-4 px-6 py-16 text-center">
            <p className="text-[1.0625rem]">{failed}</p>
            <PrimaryButton onClick={() => setAttempt((n) => n + 1)} className="h-12 text-base">
              <RefreshCw className="size-4" aria-hidden />
              Try again
            </PrimaryButton>
          </div>
        ) : (
          <div className="flex items-center justify-center gap-2 py-24 text-(--diner-muted)" aria-busy="true">
            <Loader2 className="size-5 animate-spin" aria-hidden />
            Loading your bill
          </div>
        )}
      </div>
    </DinerSheet>
  );
}
