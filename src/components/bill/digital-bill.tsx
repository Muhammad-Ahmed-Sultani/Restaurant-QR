import Image from "next/image";
import { Globe, Star } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "cn";
import type { BrandView } from "@/brands/types";
import type { DigitalBill } from "@/lib/customer/types";
import { formatPrice } from "@/lib/format";

// The customer's digital bill (SRS C-13): one bill, read-only, in the
// restaurant's brand. Used by the bill page (/b/[token]) and by the bill sheet
// on the table's ordering page. No hooks: renders on the server and client.
//
// Design: the bill is a paper slip with a perforated lower edge; the total,
// set large in the brand's display face, is the one loud thing. Everything
// else stays quiet. Under the slip, a warm review request and the owner's
// buttons (only those switched on and filled). With none, the slip ends with
// the thank-you and still reads as complete.

const LINK_ICON: Record<DigitalBill["links"][number]["kind"], ReactNode> = {
  google_review: <Star className="size-5 fill-current" aria-hidden />,
  instagram: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-5" aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="0.6" fill="currentColor" />
    </svg>
  ),
  tiktok: (
    <svg viewBox="0 0 24 24" fill="currentColor" className="size-5" aria-hidden>
      <path d="M16.2 3c.3 2.2 1.8 3.9 4 4.1v3.2a7.4 7.4 0 0 1-4-1.2v6.3a5.6 5.6 0 1 1-5.6-5.6c.3 0 .6 0 .9.1v3.3a2.4 2.4 0 1 0 1.5 2.2V3h3.2Z" />
    </svg>
  ),
  facebook: (
    <svg viewBox="0 0 24 24" fill="currentColor" className="size-5" aria-hidden>
      <path d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.6-1.5h1.6V4.4a21 21 0 0 0-2.4-.1c-2.4 0-4 1.4-4 4.1v2.2H7.7v3h2.6V21h3.2Z" />
    </svg>
  ),
  website: <Globe className="size-5" aria-hidden />,
};

export function DigitalBillView({
  bill,
  logo,
  className,
}: {
  bill: DigitalBill;
  logo: BrandView["logo"];
  className?: string;
}) {
  const money = (value: number) => formatPrice(bill.restaurant.currency_symbol, value);
  const review = bill.links.find((l) => l.kind === "google_review");
  const social = bill.links.filter((l) => l.kind !== "google_review");
  const contact = [bill.restaurant.address, bill.restaurant.phone].filter(Boolean);

  return (
    <article className={cn("text-(--diner-ink)", className)} aria-label={`Bill B-${bill.ref_no}`}>
      {/* The slip. drop-shadow (not box-shadow) so the shadow follows the perforated edge. */}
      <div className="drop-shadow-[0_14px_24px_rgb(0_0_0/0.10)]">
        <div className="bill-slip rounded-t-[1.75rem] bg-(--diner-card) px-6 pt-6 pb-9">
          <header className="flex items-center gap-3.5">
            {logo && (
              <div className="relative size-12 shrink-0 overflow-hidden rounded-2xl bg-white ring-1 ring-black/[0.06]">
                <Image src={logo.src} alt="" fill sizes="48px" className="object-contain" />
              </div>
            )}
            <div className="min-w-0">
              <h1 className="font-display text-[1.375rem] leading-tight font-semibold tracking-tight text-balance">
                {bill.restaurant.name}
              </h1>
              <p className="text-[0.9375rem] text-(--diner-muted)">Your bill</p>
            </div>
          </header>

          <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl bg-(--brand-soft) px-4 py-3.5 text-[0.9375rem]">
            <Fact term="Bill">B-{bill.ref_no}</Fact>
            <Fact term="Table">{bill.table_label}</Fact>
            <Fact term="Date">{bill.date}</Fact>
            <Fact term="Time">{bill.time}</Fact>
          </dl>

          {bill.lines.length === 0 ? (
            <p className="mt-7 text-center text-[0.9375rem] text-(--diner-muted)">There is nothing on this bill.</p>
          ) : (
            <ul className="mt-6 divide-y divide-dashed divide-(--diner-rule)" aria-label="Items">
              {bill.lines.map((line) => (
                <li key={`${line.name}-${line.price}`} className="flex items-start gap-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[1.0625rem] leading-snug font-medium break-words">{line.name}</p>
                    <p className="mt-0.5 text-[0.9375rem] text-(--diner-muted) tabular-nums">
                      {line.quantity} × {money(line.price)}
                    </p>
                  </div>
                  <p className="pt-px text-[1.0625rem] font-semibold whitespace-nowrap tabular-nums">{money(line.amount)}</p>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-2 border-t-2 border-(--diner-ink) pt-4">
            <div className="flex items-end justify-between gap-4">
              <p className="pb-1.5 text-[1.0625rem] font-semibold">
                Total
                <span className="block text-[0.875rem] font-normal text-(--diner-muted)">
                  {bill.item_count} {bill.item_count === 1 ? "item" : "items"}
                </span>
              </p>
              <p className="font-display text-[2.75rem] leading-none font-semibold tracking-tight text-(--brand-ink) tabular-nums">
                {money(bill.total)}
              </p>
            </div>
            {bill.payment_note && <p className="mt-3 text-[0.9375rem] text-(--diner-muted)">{bill.payment_note}</p>}
          </div>

          <p className="font-display mt-8 text-center text-[1.0625rem] italic">Thank you for dining with us.</p>
          {contact.length > 0 && (
            <address className="mt-2 text-center text-[0.875rem] leading-relaxed text-(--diner-muted) not-italic">
              {contact.map((line) => (
                <span key={line} className="block break-words">
                  {line}
                </span>
              ))}
            </address>
          )}
        </div>
      </div>

      {bill.links.length > 0 && (
        <section className="px-2 pt-9" aria-label="Reviews and social links">
          {review && (
            <>
              <p className="font-display text-center text-[1.5rem] leading-snug font-semibold tracking-tight text-balance">
                Enjoyed your meal?
              </p>
              <p className="mx-auto mt-1.5 max-w-[19rem] text-center text-[1rem] leading-relaxed text-(--diner-muted)">
                Kindly rate us on Google. It means a lot to us.
              </p>
              <a
                href={review.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 flex h-14 items-center justify-center gap-2.5 rounded-2xl bg-(--brand) px-6 text-[1.0625rem] font-semibold text-(--brand-fg) shadow-[0_10px_24px_-12px_rgb(0_0_0/0.45)] transition active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--brand-ink)"
              >
                {LINK_ICON.google_review}
                Rate us on Google
              </a>
            </>
          )}
          {social.length > 0 && (
            <>
              <p className={cn("text-center text-[0.9375rem] text-(--diner-muted)", review ? "mt-7" : "")}>
                {review ? "Or follow us" : "Follow us"}
              </p>
              <ul className={cn("mt-3 grid gap-2", social.length === 1 ? "grid-cols-1" : "grid-cols-2")}>
                {social.map((link, i) => (
                  <li key={link.kind} className={cn(social.length % 2 === 1 && i === social.length - 1 && social.length > 1 && "col-span-2")}>
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-(--diner-card) px-4 text-[0.9375rem] font-semibold ring-1 ring-(--diner-rule) transition active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--brand-ink)"
                    >
                      <span className="text-(--brand-ink)">{LINK_ICON[link.kind]}</span>
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </article>
  );
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[0.8125rem] text-(--brand-ink)">{term}</dt>
      <dd className="font-semibold break-words tabular-nums">{children}</dd>
    </div>
  );
}
