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
// Layout: it fills the height it is given (the bill page or the sheet) and
// only the item list scrolls. The total, the Google review request and the
// social buttons always stay in view, however long the bill (from 360x640).
// A short bill takes only the room it needs.
//
// Design: the bill is a paper slip with a perforated lower edge; the total,
// set large in the brand's display face, is the loud thing on the slip.
// Under it, the review request in its own soft card, then one compact row of
// social buttons. Each part shows only when the owner filled it and switched
// it on; with none, the slip ends with the thank-you and still reads complete.

type LinkKind = DigitalBill["links"][number]["kind"];

const SOCIAL_ICON: Record<Exclude<LinkKind, "google_review">, ReactNode> = {
  instagram: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-[1.375rem]" aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="0.6" fill="currentColor" />
    </svg>
  ),
  tiktok: (
    <svg viewBox="0 0 24 24" fill="currentColor" className="size-[1.375rem]" aria-hidden>
      <path d="M16.2 3c.3 2.2 1.8 3.9 4 4.1v3.2a7.4 7.4 0 0 1-4-1.2v6.3a5.6 5.6 0 1 1-5.6-5.6c.3 0 .6 0 .9.1v3.3a2.4 2.4 0 1 0 1.5 2.2V3h3.2Z" />
    </svg>
  ),
  facebook: (
    <svg viewBox="0 0 24 24" fill="currentColor" className="size-[1.375rem]" aria-hidden>
      <path d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.6-1.5h1.6V4.4a21 21 0 0 0-2.4-.1c-2.4 0-4 1.4-4 4.1v2.2H7.7v3h2.6V21h3.2Z" />
    </svg>
  ),
  website: <Globe className="size-[1.375rem]" aria-hidden />,
};

const LINK_FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--brand-ink)";

export function DigitalBillView({
  bill,
  logo,
  className,
  headerAside,
}: {
  bill: DigitalBill;
  logo: BrandView["logo"];
  className?: string;
  /** Something at the top right of the slip (the sheet's close button). */
  headerAside?: ReactNode;
}) {
  const money = (value: number) => formatPrice(bill.restaurant.currency_symbol, value);
  const review = bill.links.find((l) => l.kind === "google_review");
  const social = bill.links.filter(
    (l): l is DigitalBill["links"][number] & { kind: Exclude<LinkKind, "google_review"> } => l.kind !== "google_review",
  );
  const contact = [bill.restaurant.address, bill.restaurant.phone].filter(Boolean);

  return (
    <article className={cn("flex min-h-0 flex-col text-(--diner-ink)", className)} aria-label={`Bill B-${bill.ref_no}`}>
      {/* The slip. drop-shadow (not box-shadow) so the shadow follows the perforated edge. */}
      <div className="flex min-h-0 flex-col drop-shadow-[0_12px_22px_rgb(0_0_0/0.10)]">
        <div className="bill-slip flex min-h-0 flex-col rounded-t-[1.5rem] bg-(--diner-card) px-5 pt-5 pb-8">
          <header className="flex shrink-0 items-center gap-3">
            {logo && (
              <div className="relative size-11 shrink-0 overflow-hidden rounded-xl bg-white ring-1 ring-black/[0.06]">
                <Image src={logo.src} alt="" fill sizes="44px" className="object-contain" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <h1 className="font-display text-[1.25rem] leading-tight font-semibold tracking-tight text-balance">
                {bill.restaurant.name}
              </h1>
              <p className="mt-0.5 text-[0.875rem] leading-snug text-(--diner-muted)">
                <span className="font-semibold text-(--diner-ink) tabular-nums">Bill B-{bill.ref_no}</span>, table{" "}
                <span className="font-semibold text-(--diner-ink)">{bill.table_label}</span>
                <span className="block tabular-nums">
                  {bill.date}, {bill.time}
                </span>
              </p>
            </div>
            {headerAside}
          </header>

          {/* The only part that scrolls. */}
          <div className="bill-scroll -mx-5 mt-3 min-h-[3.5rem] border-t border-(--diner-rule) overflow-y-auto overscroll-contain px-5" tabIndex={0} aria-label="Items">
            {bill.lines.length === 0 ? (
              <p className="py-5 text-center text-[0.9375rem] text-(--diner-muted)">There is nothing on this bill.</p>
            ) : (
              <ul className="divide-y divide-dashed divide-(--diner-rule)">
                {bill.lines.map((line) => (
                  <li key={`${line.name}-${line.price}`} className="flex items-start gap-4 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-[1rem] leading-snug font-medium break-words">{line.name}</p>
                      <p className="text-[0.875rem] text-(--diner-muted) tabular-nums">
                        {line.quantity} × {money(line.price)}
                      </p>
                    </div>
                    <p className="pt-px text-[1rem] font-semibold whitespace-nowrap tabular-nums">{money(line.amount)}</p>
                  </li>
                ))}
              </ul>
            )}
            <p className="font-display pt-3 pb-1 text-center text-[1rem] italic">Thank you for dining with us.</p>
            {contact.length > 0 && (
              <address className="pb-2 text-center text-[0.8125rem] leading-relaxed text-(--diner-muted) not-italic">
                {contact.map((line) => (
                  <span key={line} className="block break-words">
                    {line}
                  </span>
                ))}
              </address>
            )}
          </div>

          <div className="shrink-0 border-t-2 border-(--diner-ink) pt-3">
            <div className="flex items-end justify-between gap-3">
              <p className="shrink-0 pb-1 text-[1rem] leading-tight font-semibold">
                Total
                <span className="block text-[0.8125rem] font-normal text-(--diner-muted)">
                  {bill.item_count} {bill.item_count === 1 ? "item" : "items"}
                </span>
              </p>
              <p className="font-display min-w-0 text-[clamp(1.75rem,9vw,2.25rem)] leading-none font-semibold tracking-tight whitespace-nowrap text-(--brand-ink) tabular-nums">
                {money(bill.total)}
              </p>
            </div>
            {bill.payment_note && <p className="mt-1.5 text-[0.8125rem] text-(--diner-muted)">{bill.payment_note}</p>}
          </div>
        </div>
      </div>

      {(review || social.length > 0) && (
        <section className="shrink-0 pt-3" aria-label="Reviews and social links">
          {review && (
            <div className="rounded-[1.25rem] bg-(--brand-soft) px-3.5 pt-3 pb-3.5">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-(--diner-card) text-[#e8a317] shadow-[0_2px_6px_-2px_rgb(0_0_0/0.2)]">
                  <Star className="size-[1.125rem] fill-current" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="font-display text-[1.125rem] leading-tight font-semibold tracking-tight">Enjoyed your meal?</p>
                  <p className="mt-0.5 text-[0.9375rem] leading-snug text-(--diner-ink)/80">
                    Please review us on Google. It means a lot to us.
                  </p>
                </div>
              </div>
              <a
                href={review.url}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  "mt-2.5 flex h-12 items-center justify-center rounded-xl bg-(--brand) px-5 text-[1rem] font-semibold text-(--brand-fg) shadow-[0_8px_20px_-10px_rgb(0_0_0/0.5)] transition active:scale-[0.98]",
                  LINK_FOCUS,
                )}
              >
                Review us on Google
              </a>
            </div>
          )}
          {social.length > 0 && (
            <div className={cn("flex items-center justify-between gap-3 px-1", review ? "pt-2.5" : "pt-1")}>
              <p className="text-[0.9375rem] font-medium text-(--diner-muted)">Follow us</p>
              <ul className="flex gap-2">
                {social.map((link) => (
                  <li key={link.kind}>
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={link.label}
                      title={link.label}
                      className={cn(
                        "grid size-11 place-items-center rounded-full bg-(--diner-card) text-(--brand-ink) ring-1 ring-(--diner-rule) transition active:scale-95",
                        LINK_FOCUS,
                      )}
                    >
                      {SOCIAL_ICON[link.kind]}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </article>
  );
}
