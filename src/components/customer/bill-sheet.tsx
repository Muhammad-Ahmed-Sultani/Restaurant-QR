"use client";

import { Loader2, ReceiptText, Wallet } from "lucide-react";
import { formatPrice } from "@/lib/format";
import { Blank, PrimaryButton, SecondaryButton } from "./bits";
import { DinerSheet } from "./diner-sheet";

// C-11 Request Bill, step 1: show what the bill will be before asking for it.
// `total` is null while the orders are still loading. Nothing to pay yet: say
// so and send nothing.
export function BillSheet({
  open,
  onOpenChange,
  total,
  currency,
  tableLabel,
  paymentNote,
  sending,
  error,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  total: number | null;
  currency: string;
  tableLabel: string;
  paymentNote: string;
  sending: boolean;
  error: string | null;
  onConfirm: () => void;
}) {
  const nothing = total === 0;
  return (
    <DinerSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Request the bill"
      description={`Table ${tableLabel}`}
      footer={
        nothing ? (
          <SecondaryButton onClick={() => onOpenChange(false)} className="h-14 w-full">
            OK
          </SecondaryButton>
        ) : (
          <>
            {error && (
              <p role="alert" className="mb-3 rounded-xl bg-red-50 px-3.5 py-2.5 text-[0.9375rem] text-red-800">
                {error}
              </p>
            )}
            <PrimaryButton
              onClick={onConfirm}
              disabled={sending || total === null}
              aria-busy={sending}
              className="w-full"
            >
              {sending ? (
                <>
                  <Loader2 className="size-5 animate-spin" aria-hidden />
                  Asking for the bill…
                </>
              ) : (
                "Confirm, bring the bill"
              )}
            </PrimaryButton>
            <SecondaryButton onClick={() => onOpenChange(false)} className="mt-2 w-full bg-transparent">
              Not now
            </SecondaryButton>
          </>
        )
      }
    >
      {nothing ? (
        <Blank icon={<ReceiptText aria-hidden />} title="Nothing to pay yet" className="pt-2 pb-8">
          Your bill appears here after you order. No request was sent.
        </Blank>
      ) : (
        <div className="pb-6">
          <div className="rounded-3xl bg-(--brand-soft) px-5 py-5">
            <p className="text-[0.9375rem] font-medium text-(--brand-ink)">Table total</p>
            {total === null ? (
              <div className="mt-2 h-10 w-40 animate-pulse rounded-lg bg-black/[0.07]" aria-label="Loading the total" />
            ) : (
              <p className="font-display mt-1 text-[2.5rem] leading-none font-semibold tracking-tight tabular-nums">
                {formatPrice(currency, total)}
              </p>
            )}
            {paymentNote && (
              <p className="mt-4 flex items-center gap-2 text-[0.9375rem] text-(--diner-ink)">
                <Wallet className="size-[1.125rem] shrink-0 text-(--brand-ink)" aria-hidden />
                {paymentNote}
              </p>
            )}
          </div>
          <p className="mt-4 text-[0.9375rem] leading-relaxed text-(--diner-muted)">
            A member of staff will bring the bill to your table. Cancelled orders are not included.
          </p>
        </div>
      )}
    </DinerSheet>
  );
}
