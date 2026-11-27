"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const MUTE_KEY = "counter:muted";

type WakeLockSentinelLike = { released: boolean; release(): Promise<void>; addEventListener(type: "release", cb: () => void): void };
type WakeLockApi = { request(type: "screen"): Promise<WakeLockSentinelLike> };

// "Start shift" (K-02) and the sound switch. The Start shift tap is the user
// gesture that lets the browser play sound (the alarm engine is unlocked in
// the same tap) and asks for the Screen Wake Lock. The lock is released by
// the browser when the tab is hidden, so it is requested again when the page
// is visible. Without Wake Lock support the shift simply runs without it.
// Muting is remembered on this device; while muted the dashboard shows what
// is waiting.
export function useShift() {
  const [started, setStarted] = useState(false);
  const [muted, setMuted] = useState(false);
  const [awake, setAwake] = useState(false);
  const lock = useRef<WakeLockSentinelLike | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        setMuted(window.localStorage.getItem(MUTE_KEY) === "1");
      } catch {}
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  const requestWakeLock = useCallback(async () => {
    const api = (navigator as Navigator & { wakeLock?: WakeLockApi }).wakeLock;
    if (!api || (lock.current && !lock.current.released)) return;
    try {
      const sentinel = await api.request("screen");
      lock.current = sentinel;
      setAwake(true);
      sentinel.addEventListener("release", () => setAwake(false));
    } catch {
      setAwake(false); // denied or unsupported here: continue without it
    }
  }, []);

  const start = useCallback(() => {
    setStarted(true);
    void requestWakeLock();
  }, [requestWakeLock]);

  useEffect(() => {
    if (!started) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") void requestWakeLock();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [started, requestWakeLock]);

  useEffect(
    () => () => {
      void lock.current?.release().catch(() => {});
    },
    [],
  );

  const setSound = useCallback((on: boolean) => {
    setMuted(!on);
    try {
      window.localStorage.setItem(MUTE_KEY, on ? "0" : "1");
    } catch {}
  }, []);

  return { started, start, muted, setSound, awake };
}
