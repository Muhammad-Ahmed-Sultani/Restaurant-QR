import type { Brand, BrandView } from "./types";
import { brandTheme, dinerVars, staffVars } from "@/lib/brand-theme";
import { defaultBrand } from "./default";
import { demoBrand } from "./demo";

// Brands by restaurant slug. Add a restaurant: create src/brands/<slug>/index.ts
// and list it here (see README, "Brands"). Unknown slugs get the default brand.
const BRANDS: Record<string, Brand> = {
  demo: demoBrand,
};

export function getBrand(slug: string | null | undefined): Brand {
  return (slug && BRANDS[slug]) || defaultBrand;
}

export function brandView(slug: string | null | undefined): BrandView {
  const brand = getBrand(slug);
  const theme = brandTheme(brand.primary);
  const fonts = [brand.fonts?.display, brand.fonts?.body].filter((font) => font !== undefined);
  return {
    logo: brand.logo ? { src: brand.logo.src, width: brand.logo.width, height: brand.logo.height } : null,
    fontClassName: fonts.map((font) => font.variable).join(" "),
    vars: dinerVars(theme),
    staffVars: staffVars(theme),
  };
}

export type { Brand, BrandView } from "./types";
