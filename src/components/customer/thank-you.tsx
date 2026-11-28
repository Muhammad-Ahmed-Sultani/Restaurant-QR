"use client";

import Image from "next/image";
import { useEffect } from "react";
import type { BrandView } from "@/brands/types";

// Full-screen thank-you after the table's visit ended (SRS C-14). Only the
// restaurant, warm words and how to order again: no menu, orders, cart,
// waiter, bill or chat. Set in the restaurant's brand colour, with the logo
// served on a plate under a pool of light, like the table itself at the end
// of a meal. Leaving it takes a new scan of the table QR (the page cannot
// close the browser tab).
export function ThankYou({ name, logo }: { name: string; logo: BrandView["logo"] }) {
  // The phone's status bar takes the brand colour while this is on screen.
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const brand = getComputedStyle(document.querySelector(".diner") ?? document.body).getPropertyValue("--brand").trim();
    if (!meta || !brand) return;
    const before = meta.content;
    meta.content = brand;
    return () => {
      meta.content = before;
    };
  }, []);

  return (
    <main
      aria-labelledby="thanks-title"
      className="relative isolate flex min-h-dvh flex-1 flex-col overflow-hidden bg-(--brand) px-7 pt-[max(3.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] text-center text-(--brand-fg)"
    >
      {/* The light over the table, and a little depth at the edges. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(75%_48%_at_50%_0%,color-mix(in_oklab,var(--brand-fg)_16%,transparent),transparent_72%),radial-gradient(120%_70%_at_50%_120%,rgb(0_0_0/0.22),transparent_70%)]"
      />

      <div className="flex flex-1 flex-col items-center justify-center">
        <div className="thanks-rise relative grid size-40 place-items-center rounded-full ring-1 ring-current/25">
          <div className="absolute inset-3 rounded-full ring-1 ring-current/10" aria-hidden />
          <div className="grid size-[6.75rem] place-items-center rounded-full bg-white shadow-[0_22px_44px_-16px_rgb(0_0_0/0.55)]">
            {logo ? (
              <div className="relative size-16 overflow-hidden rounded-[1.15rem]">
                <Image src={logo.src} alt="" fill sizes="64px" className="object-contain" priority />
              </div>
            ) : (
              <span className="font-display text-[2.75rem] leading-none font-semibold text-(--brand-ink)" aria-hidden>
                {name.trim().charAt(0).toUpperCase()}
              </span>
            )}
          </div>
        </div>

        <p className="thanks-rise mt-7 text-[1rem] font-semibold opacity-85 [animation-delay:90ms]">{name}</p>

        <h1
          id="thanks-title"
          className="thanks-rise font-display mt-3 max-w-[18rem] text-[2.5rem] leading-[1.04] font-semibold tracking-tight text-balance [animation-delay:160ms]"
        >
          Thank you for dining with us
        </h1>

        <p className="thanks-rise mt-5 max-w-[20rem] text-[1.0625rem] leading-relaxed text-pretty opacity-90 [animation-delay:240ms]">
          Thank you for your order and for spending your time with us today. We hope every bite was a pleasure,
          and we look forward to welcoming you back.
        </p>
      </div>

      <p className="thanks-rise mx-auto mt-10 max-w-[17rem] text-[0.875rem] leading-snug text-balance opacity-75 [animation-delay:400ms]">
        To order again, scan the QR code on your table.
      </p>
    </main>
  );
}
