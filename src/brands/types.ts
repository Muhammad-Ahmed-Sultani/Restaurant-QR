import type { NextFontWithVariable } from "next/dist/compiled/@next/font";
import type { StaticImageData } from "next/image";

// One restaurant's look. Set by us in code (src/brands/<slug>/index.ts), not
// by the owner. Name and currency symbol stay in the restaurant's settings.
export type Brand = {
  /** Square-ish logo image imported from the brand folder, or null for none. */
  logo: StaticImageData | null;
  /** "#rrggbb". Text colours on and around it are derived (src/lib/brand-theme.ts). */
  primary: string;
  /**
   * Optional fonts from next/font. Use variable "--font-brand-display" for
   * headings and prices, "--font-brand-body" for everything else, and
   * preload: false (every brand's font file is in the customer page bundle).
   * Missing fonts fall back to Geist.
   */
  fonts?: { display?: NextFontWithVariable; body?: NextFontWithVariable };
};

/** What a page needs from a brand. Plain data, safe to pass to client components. */
export type BrandView = {
  logo: { src: string; width: number; height: number } | null;
  /** Font variable class names; put on the element that also gets `vars`. */
  fontClassName: string;
  /** CSS custom properties for the customer app. */
  vars: Record<string, string>;
  /** CSS custom properties for the counter and admin (shadcn tokens). */
  staffVars: Record<string, string>;
};
