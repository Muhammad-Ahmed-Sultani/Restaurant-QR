import type { CSSProperties } from "react";
import { Suspense } from "react";
import { ReceiptText } from "lucide-react";
import { brandView } from "@/brands";
import { DigitalBillView } from "@/components/bill/digital-bill";
import { loadDigitalBill } from "@/lib/customer/digital-bill";

// The customer's digital bill (SRS C-13), opened from the receipt's QR code or
// from the table's ordering page. Read-only: it shows the bill as currently
// stored, and nothing can be ordered or changed here. The address uses the
// bill's long random token only.
type Params = Promise<{ billToken: string }>;

export default function BillPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<BillSkeleton />}>
      <BillEntry params={params} />
    </Suspense>
  );
}

async function BillEntry({ params }: { params: Params }) {
  const { billToken } = await params;
  const bill = await loadDigitalBill(billToken);
  if (!bill) return <BillNotFound />;
  const brand = brandView(bill.restaurant.slug);
  return (
    <main
      style={brand.vars as CSSProperties}
      className={`${brand.fontClassName} mx-auto flex h-dvh w-full max-w-md flex-col px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]`}
    >
      {/* Fills the window; only the item list scrolls (the total, review and social links stay in view). */}
      <DigitalBillView bill={bill} logo={brand.logo} />
    </main>
  );
}

function BillNotFound() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-8 py-16 text-center">
      <div className="grid size-20 place-items-center rounded-full bg-(--diner-card) shadow-[0_8px_24px_-12px_rgb(0_0_0/0.3)] ring-1 ring-black/[0.05]">
        <ReceiptText className="size-9" aria-hidden />
      </div>
      <h1 className="font-display mt-7 text-[1.75rem] leading-tight font-semibold tracking-tight text-balance">
        We couldn&apos;t find this bill.
      </h1>
      <p className="mt-2 max-w-[18rem] text-[1.0625rem] text-(--diner-muted)">
        The link may be incomplete. Scan the QR code on your receipt again, or ask the staff.
      </p>
    </main>
  );
}

function BillSkeleton() {
  return (
    <div className="mx-auto w-full max-w-md px-4 pt-5" aria-busy="true" aria-label="Loading your bill">
      <div className="h-[30rem] animate-pulse rounded-t-[1.75rem] bg-black/[0.05]" />
    </div>
  );
}
