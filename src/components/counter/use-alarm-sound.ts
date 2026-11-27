"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  idleScheduler,
  interrupted,
  nextSound,
  queueChat as queueChatSound,
  type AlarmKind,
  type SoundKind,
} from "@/lib/alarms";
import { useWorkerInterval } from "./use-worker-interval";

const FILES: Record<SoundKind, string> = {
  new: "/sounds/new-order.wav",
  late: "/sounds/late.wav",
  service: "/sounds/service.wav",
  chat: "/sounds/chat.wav",
};
const TICK_MS = 250;
const FADE_S = 0.06;

/** "on": sound can play. "blocked": the browser has not allowed sound yet (needs a tap). */
export type AudioStatus = "starting" | "on" | "blocked" | "unsupported";

type Playing = { kind: SoundKind; source: AudioBufferSourceNode; gain: GainNode };
type Logged = { sound: SoundKind; at: string; active: AlarmKind[] };
declare global {
  interface Window {
    /** The last sounds the counter started, newest last (to check which sound played). */
    __counterSounds?: Logged[];
  }
}

// Plays the counter alarms; src/lib/alarms.ts decides what and when.
//   * Web Audio with one AudioContext: sounds start precisely, never overlap
//     and keep playing in a background tab or a minimised window.
//   * The scheduler runs on a Web Worker tick, so it is not slowed down in
//     the background either.
//   * The context is created on load. If the browser already allows sound
//     (for example in the installed app), alarms ring at once; otherwise the
//     Start shift tap (or "Turn sound on") unlocks it.
//   * Muted: nothing plays, and a sound that is playing stops at once.
export function useAlarmSound(active: ReadonlySet<AlarmKind>, muted: boolean) {
  const [status, setStatus] = useState<AudioStatus>("starting");
  const [current, setCurrent] = useState<SoundKind | null>(null);
  const context = useRef<AudioContext | null>(null);
  const buffers = useRef<Partial<Record<SoundKind, AudioBuffer>>>({});
  const scheduler = useRef(idleScheduler());
  const playing = useRef<Playing | null>(null);
  const activeRef = useRef(active);
  const mutedRef = useRef(muted);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  const stop = useCallback(() => {
    const entry = playing.current;
    const ctx = context.current;
    if (!entry || !ctx) return;
    playing.current = null;
    setCurrent(null);
    try {
      entry.gain.gain.setTargetAtTime(0, ctx.currentTime, FADE_S / 3);
      entry.source.stop(ctx.currentTime + FADE_S);
    } catch {
      // already stopped
    }
  }, []);

  useEffect(() => {
    mutedRef.current = muted;
    if (muted) stop();
    // Unmuted (or first run): everything still waiting rings straight away, in turn.
    scheduler.current = idleScheduler();
  }, [muted, stop]);

  useEffect(() => {
    const Ctor =
      window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) {
      const id = window.setTimeout(() => setStatus("unsupported"), 0);
      return () => window.clearTimeout(id);
    }
    const ctx = new Ctor();
    context.current = ctx;
    const update = () => setStatus(ctx.state === "running" ? "on" : "blocked");
    ctx.addEventListener("statechange", update);
    const first = window.setTimeout(update, 0);
    let disposed = false;
    for (const [kind, url] of Object.entries(FILES) as [SoundKind, string][]) {
      fetch(url)
        .then((response) => response.arrayBuffer())
        .then((bytes) => ctx.decodeAudioData(bytes))
        .then((buffer) => {
          if (!disposed) buffers.current[kind] = buffer;
        })
        .catch(() => {});
    }
    return () => {
      disposed = true;
      window.clearTimeout(first);
      ctx.removeEventListener("statechange", update);
      void ctx.close().catch(() => {});
      context.current = null;
    };
  }, []);

  /** Call inside a tap (Start shift, "Turn sound on"): browsers allow sound after it. */
  const unlock = useCallback(() => {
    const ctx = context.current;
    if (!ctx) return;
    void ctx.resume().catch(() => {});
    // A silent one-sample buffer also unlocks Safari.
    try {
      const source = ctx.createBufferSource();
      source.buffer = ctx.createBuffer(1, 1, 22_050);
      source.connect(ctx.destination);
      source.start();
    } catch {}
  }, []);

  const play = useCallback((kind: SoundKind) => {
    const ctx = context.current;
    const buffer = buffers.current[kind];
    if (!ctx || !buffer) return;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.connect(gain).connect(ctx.destination);
    const entry: Playing = { kind, source, gain };
    source.onended = () => {
      if (playing.current === entry) {
        playing.current = null;
        setCurrent(null);
      }
    };
    playing.current = entry;
    setCurrent(kind);
    source.start();
    const log = (window.__counterSounds ??= []);
    log.push({ sound: kind, at: new Date().toISOString(), active: [...activeRef.current] });
    if (log.length > 200) log.splice(0, log.length - 200);
  }, []);

  useWorkerInterval(() => {
    const ctx = context.current;
    if (!ctx || ctx.state !== "running" || mutedRef.current) return;
    const now = Date.now();
    const active = activeRef.current;
    const entry = playing.current;
    // Its alarm was handled (or resolved elsewhere): stop this sound now.
    if (entry && entry.kind !== "chat" && !active.has(entry.kind)) {
      stop();
      scheduler.current = interrupted(scheduler.current, now);
    }
    const loaded = buffers.current;
    if (!loaded.new || !loaded.late || !loaded.service || !loaded.chat) return;
    const next = nextSound(scheduler.current, active, now, {
      new: loaded.new.duration * 1000,
      late: loaded.late.duration * 1000,
      service: loaded.service.duration * 1000,
      chat: loaded.chat.duration * 1000,
    });
    scheduler.current = next.state;
    if (next.sound) play(next.sound);
  }, TICK_MS);

  /** A new customer message: one soft sound at the next free moment (none while muted). */
  const queueChat = useCallback(() => {
    if (!mutedRef.current) scheduler.current = queueChatSound(scheduler.current);
  }, []);

  return { status, unlock, queueChat, current };
}
