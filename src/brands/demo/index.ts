import { Fraunces } from "next/font/google";
import type { Brand } from "../types";
import logo from "./logo.svg";

const display = Fraunces({
  subsets: ["latin"],
  variable: "--font-brand-display",
  axes: ["opsz"],
  preload: false,
});

// "Demo Restaurant" (slug "demo"), the restaurant used for pitches.
export const demoBrand: Brand = {
  logo,
  primary: "#0f4c5c",
  fonts: { display },
};
