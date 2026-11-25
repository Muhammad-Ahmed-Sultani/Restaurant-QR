"use client";

import { useEffect, useState } from "react";

// How far the on-screen keyboard covers the bottom of the layout viewport, so
// the fixed bottom bar (chat input, tabs) can sit just above it.
//   * Android Chrome: the viewport meta "interactive-widget=resizes-content"
//     (src/app/t/[token]/layout.tsx) shrinks the page itself, so this stays 0.
//   * iOS Safari: the keyboard only shrinks the visual viewport; the gap
//     between its bottom and the layout bottom is the keyboard height.
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () =>
      setInset(Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)));
    const first = window.requestAnimationFrame(update);
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      window.cancelAnimationFrame(first);
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}
