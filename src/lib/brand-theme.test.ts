import assert from "node:assert/strict";
import { test } from "node:test";
import { brandTheme, contrast } from "./brand-theme";

// Very different brand colours must all give readable text (WCAG 4.5:1).
const SAMPLES = {
  "dark green": "#0b3d2e",
  "bright yellow": "#ffd400",
  "deep red": "#8b0f1a",
  white: "#ffffff",
  black: "#000000",
  "mid grey": "#808080",
  "light pink": "#f7c6d9",
};

for (const [name, color] of Object.entries(SAMPLES)) {
  test(`${name}: text on the brand colour is readable`, () => {
    const theme = brandTheme(color);
    assert.ok(contrast(theme.primary, theme.onPrimary) >= 4.5, `${contrast(theme.primary, theme.onPrimary)}`);
  });
  test(`${name}: brand text on white, page and tint is readable`, () => {
    const theme = brandTheme(color);
    for (const surface of ["#ffffff", "#f3f3f1", theme.soft]) {
      assert.ok(contrast(theme.ink, surface) >= 4.5, `${theme.ink} on ${surface}`);
    }
  });
}

test("a dark brand keeps its own colour as ink and gets white text", () => {
  const theme = brandTheme("#0b3d2e");
  assert.equal(theme.ink, "#0b3d2e");
  assert.equal(theme.onPrimary, "#ffffff");
});

test("a light brand gets dark text and a darker ink", () => {
  const theme = brandTheme("#ffd400");
  assert.equal(theme.onPrimary, "#141414");
  assert.notEqual(theme.ink, "#ffd400");
});

test("an invalid colour falls back to the neutral default", () => {
  assert.equal(brandTheme("red").primary, "#2b2d31");
});
