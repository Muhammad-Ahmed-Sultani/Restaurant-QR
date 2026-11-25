"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const SOUND_URL = "/sounds/new-order.wav";
// Waiter/bill requests and customer messages: a different, shorter sound.
const SERVICE_SOUND_URL = "/sounds/service.wav";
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
  const [pings, setPings] = useState(0);
  const audio = useRef<HTMLAudioElement | null>(null);
  const serviceAudio = useRef<HTMLAudioElement | null>(null);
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
    const service = new Audio(SERVICE_SOUND_URL);
    element.preload = "auto";
    service.preload = "auto";
    audio.current = element;
    serviceAudio.current = service;
    setStarted(true);
    // Silent play inside the tap: from now on play() is allowed.
    await Promise.all(
      [element, service].map(async (el) => {
        try {
          el.muted = true;
          await el.play();
          el.pause();
          el.currentTime = 0;
        } catch {
          // Autoplay still blocked (rare): the next sound will try again.
        } finally {
          el.muted = false;
        }
      }),
    );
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

  // Plays `count` sounds, spaced out. Counted even when muted (the count is
  // what the dashboard announced; muting only silences it).
  const play = useCallback(
    (count: number, source: { current: HTMLAudioElement | null }, counted: (update: (n: number) => number) => void) => {
      for (let i = 0; i < count; i++) {
        const timer = window.setTimeout(() => {
          queue.current = queue.current.filter((t) => t !== timer);
          counted((n) => n + 1);
          const element = source.current;
          if (!element || mutedRef.current) return;
          element.currentTime = 0;
          void element.play().catch(() => {});
        }, i * GAP_MS);
        queue.current.push(timer);
      }
    },
    [],
  );

  // One chime per new order; one service sound per new request or message.
  const chime = useCallback((count: number) => play(count, audio, setChimes), [play]);
  const ping = useCallback((count: number) => play(count, serviceAudio, setPings), [play]);

  return { started, start, muted, toggleMute, awake, chime, chimes, ping, pings };
}
