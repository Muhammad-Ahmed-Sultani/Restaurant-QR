"use client";

import { useEffect, useRef } from "react";

// setInterval that keeps time when the counter tab is in the background or
// the window is minimised. Browsers slow main-page timers in hidden tabs (to
// once a minute after a while); timers inside a Web Worker are not slowed.
// The worker only says "tick"; the callback runs on the page as usual.
// Falls back to a normal setInterval where workers are unavailable.
export function useWorkerInterval(callback: () => void, ms: number) {
  const saved = useRef(callback);
  useEffect(() => {
    saved.current = callback;
  }, [callback]);

  useEffect(() => {
    const tick = () => saved.current();
    let worker: Worker | null = null;
    let url: string | null = null;
    let timer: number | null = null;
    try {
      url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms});`], { type: "text/javascript" }));
      worker = new Worker(url);
      worker.onmessage = tick;
    } catch {
      timer = window.setInterval(tick, ms);
    }
    return () => {
      worker?.terminate();
      if (url) URL.revokeObjectURL(url);
      if (timer !== null) window.clearInterval(timer);
    };
  }, [ms]);
}
