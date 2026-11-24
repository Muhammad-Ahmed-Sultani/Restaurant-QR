import type { CSSProperties } from "react";
import { isHexColor, readableForeground } from "@/lib/color";

// Fallback when the restaurant has not picked a colour: a deep basil green.
export const DEFAULT_BRAND = "#1f6f54";

// CSS variables for the restaurant colour. Applied on the page root and on
// portaled popups (sheet, dialog), which render outside the page root.
export function brandStyle(color: string | null): CSSProperties {
  const brand = color && isHexColor(color) ? color : DEFAULT_BRAND;
  return { "--brand": brand, "--brand-fg": readableForeground(brand) } as CSSProperties;
}

// Class names that go with brandStyle (base tokens + derived brand tints).
export const BRAND_SCOPE = "diner diner-brand";
