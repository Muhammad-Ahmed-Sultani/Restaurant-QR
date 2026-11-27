// Turns a brand's primary colour into the colours the UI actually uses, so any
// colour (very light, very dark, loud) stays readable. Pure and client-safe.
// Contrast follows WCAG 2: 4.5:1 for text.

export type BrandTheme = {
  /** The brand colour itself: filled buttons, active chips. */
  primary: string;
  /** Text and icons on top of `primary` (black or white, whichever reads better). */
  onPrimary: string;
  /** Brand-coloured text and icons on light surfaces; darkened when the brand is too light. */
  ink: string;
  /** Very light tint for quiet surfaces (secondary buttons, badges). */
  soft: string;
  /** Light tint for lines and focus rings. */
  line: string;
};

const HEX = /^#[0-9a-fA-F]{6}$/;
// Light surfaces the brand ink must read on (customer page, cards).
const WHITE = "#ffffff";
const PAGE = "#f3f3f1";
const DARK_TEXT = "#141414";
const BLACK = "#000000";

type Rgb = [number, number, number];

function toRgb(hex: string): Rgb {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
}

function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
}

// `weight` of `a`, the rest `b`, in sRGB.
export function mix(a: string, b: string, weight: number): string {
  const [x, y] = [toRgb(a), toRgb(b)];
  return toHex([0, 1, 2].map((i) => x[i] * weight + y[i] * (1 - weight)) as Rgb);
}

export function luminance(hex: string): number {
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = toRgb(hex).map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

export function isHexColor(value: string): boolean {
  return HEX.test(value);
}

/** Black-ish or white, whichever has more contrast on `background`. */
export function readableOn(background: string): string {
  return contrast(background, WHITE) >= contrast(background, DARK_TEXT) ? WHITE : DARK_TEXT;
}

export function brandTheme(primary: string, fallback = "#2b2d31"): BrandTheme {
  const base = (isHexColor(primary) ? primary : fallback).toLowerCase();
  const soft = mix(base, WHITE, 0.1);
  const line = mix(base, WHITE, 0.3);
  // Darken towards black in small steps until the ink reads on every light surface.
  let ink = base;
  for (let step = 1; step <= 20; step++) {
    if ([WHITE, PAGE, soft].every((surface) => contrast(ink, surface) >= 4.5)) break;
    ink = mix(base, BLACK, 1 - step * 0.05);
  }
  return { primary: base, onPrimary: readableOn(base), ink, soft, line };
}

/** CSS custom properties for the customer app (see .diner in globals.css). */
export function dinerVars(theme: BrandTheme): Record<string, string> {
  return {
    "--brand": theme.primary,
    "--brand-fg": theme.onPrimary,
    "--brand-ink": theme.ink,
    "--brand-soft": theme.soft,
    "--brand-line": theme.line,
  };
}

/** shadcn tokens used by the counter and admin (buttons, active links, focus). */
export function staffVars(theme: BrandTheme): Record<string, string> {
  return {
    "--primary": theme.primary,
    "--primary-foreground": theme.onPrimary,
    "--sidebar-primary": theme.primary,
    "--sidebar-primary-foreground": theme.onPrimary,
    "--ring": theme.ink,
  };
}
