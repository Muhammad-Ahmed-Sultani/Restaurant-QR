"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const SOUND_URL = "/sounds/new-order.wav";
const MUTE_KEY = "counter:muted";
const GAP_MS = 1_200; // several new orders: one chime each, spaced out

type WakeLockSentinelLike = { released: boolean; release(): Promise<void>; addEventListener(type: "release", cb: () => void): void };
type WakeLockApi = { request(type: "screen"): Promise<WakeLockSentinelLike> };

// "Start shift" (K-02): the tap unlocks audio (browsers block sound until a
// user gesture) and asks for the Screen Wake Lock. The lock is released by the
// browser when the tab is hidden, so it is requested again when the page is
// visible. Without Wake Lock support the shift simply runs without it.
export function useShift() {
  const [started, setStarted] = useState(false);
  const [muted, setMuted] = useState(false);
  const [awake, setAwake] = useState(false);
  const [chimes, setChimes] = useState(0);
  const audio = useRef<HTMLAudioElement | null>(null);
  const lock = useRef<WakeLockSentinelLike | null>(null);
  const queue = useRef<number[]>([]);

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

  const start = useCallback(async () => {
    const element = new Audio(SOUND_URL);
    element.preload = "auto";
    audio.current = element;
    setStarted(true);
    try {
      // Silent play inside the tap: from now on play() is allowed.
      element.muted = true;
      await element.play();
      element.pause();
      element.currentTime = 0;
    } catch {
      // Autoplay still blocked (rare): the next chime will try again.
    } finally {
      element.muted = false;
    }
    await requestWakeLock();
  }, [requestWakeLock]);

  useEffect(() => {
    if (!started) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") void requestWakeLock();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [started, requestWakeLock]);

  useEffect(() => {
    const timers = queue.current;
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      void lock.current?.release().catch(() => {});
    };
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((value) => {
      try {
        window.localStorage.setItem(MUTE_KEY, value ? "0" : "1");
      } catch {}
      return !value;
    });
  }, []);

  const mutedRef = useRef(muted);
  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  // One chime per new order. Counted even when muted (the count is what the
  // dashboard announced; muting only silences it).
  const chime = useCallback((count: number) => {
    for (let i = 0; i < count; i++) {
      const timer = window.setTimeout(() => {
        queue.current = queue.current.filter((t) => t !== timer);
        setChimes((n) => n + 1);
        const element = audio.current;
        if (!element || mutedRef.current) return;
        element.currentTime = 0;
        void element.play().catch(() => {});
      }, i * GAP_MS);
      queue.current.push(timer);
    }
  }, []);

  return { started, start, muted, toggleMute, awake, chime, chimes };
}
