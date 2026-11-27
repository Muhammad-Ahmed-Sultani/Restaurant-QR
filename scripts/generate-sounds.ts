// Writes the counter's alarm sounds into public/sounds (SRS K-03, K-05, K-07, K-08):
//   new-order.wav  new order waiting: three quick notes rising, high (C6 E6 G6)
//   late.wav       order past its ready time: four fast even taps, low (D5 A4 D5 A4)
//   service.wav    waiter or bill request: a slow two-note "ding-dong" (E5 C5)
//   chat.wav       new customer message: one soft, short blip, quieter than the rest
//
//   npx tsx scripts/generate-sounds.ts
//
// The three alarms differ in pitch (high / low / middle) and rhythm (rising
// run / fast taps / two slow notes) so staff can tell them apart without
// looking. Each is under 1.1 s: the counter repeats them every few seconds and
// plays them one at a time (src/lib/alarms.ts).
// Synthesised here (no downloaded audio, no licence questions). Each note is a
// sine with quiet partials, a 6 ms fade-in to avoid clicks and an exponential
// decay. 22.05 kHz, 16-bit mono PCM.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const RATE = 22_050;

type Note = { freq: number; start: number; decay: number; gain: number };
type Sound = { file: string; length: number; peak: number; notes: Note[]; partials: [multiple: number, gain: number][] };

const SOUNDS: Sound[] = [
  {
    file: "new-order.wav",
    length: 0.9,
    peak: 0.8,
    notes: [
      { freq: 1046.5, start: 0, decay: 0.2, gain: 0.5 },
      { freq: 1318.5, start: 0.13, decay: 0.22, gain: 0.55 },
      { freq: 1568.0, start: 0.26, decay: 0.38, gain: 0.6 },
    ],
    partials: [
      [2, 0.15],
      [3, 0.04],
    ],
  },
  {
    file: "late.wav",
    length: 0.78,
    peak: 0.8,
    notes: [
      { freq: 587.3, start: 0, decay: 0.075, gain: 0.7 },
      { freq: 440.0, start: 0.15, decay: 0.075, gain: 0.7 },
      { freq: 587.3, start: 0.3, decay: 0.075, gain: 0.7 },
      { freq: 440.0, start: 0.45, decay: 0.12, gain: 0.7 },
    ],
    partials: [
      [4, 0.1],
      [2, 0.08],
    ],
  },
  {
    file: "service.wav",
    length: 1.05,
    peak: 0.8,
    notes: [
      { freq: 659.3, start: 0, decay: 0.32, gain: 0.6 },
      { freq: 523.3, start: 0.36, decay: 0.42, gain: 0.6 },
    ],
    partials: [
      [2, 0.22],
      [3, 0.06],
    ],
  },
  {
    file: "chat.wav",
    length: 0.3,
    peak: 0.45,
    notes: [
      { freq: 880.0, start: 0, decay: 0.05, gain: 0.6 },
      { freq: 1318.5, start: 0.07, decay: 0.07, gain: 0.5 },
    ],
    partials: [[2, 0.1]],
  },
];

function render({ length, peak: level, notes, partials }: Sound): Buffer {
  const samples = new Float64Array(Math.round(RATE * length));
  for (const note of notes) {
    const offset = Math.round(note.start * RATE);
    for (let i = offset; i < samples.length; i++) {
      const t = (i - offset) / RATE;
      const attack = Math.min(1, t / 0.006);
      const envelope = attack * Math.exp(-t / note.decay);
      let tone = Math.sin(2 * Math.PI * note.freq * t);
      for (const [multiple, gain] of partials) tone += gain * Math.sin(2 * multiple * Math.PI * note.freq * t);
      samples[i] += note.gain * envelope * tone;
    }
  }

  // Normalise to `level` of full scale (alarms 80 %, chat quieter) and fade out the last 50 ms.
  const peak = samples.reduce((max, s) => Math.max(max, Math.abs(s)), 0) || 1;
  const fadeStart = samples.length - Math.round(0.05 * RATE);
  const pcm = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) => {
    const fade = i > fadeStart ? (samples.length - i) / (samples.length - fadeStart) : 1;
    pcm.writeInt16LE(Math.round((s / peak) * level * fade * 32767), i * 2);
  });

  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28); // byte rate
  header.writeUInt16LE(2, 32); // block align
  header.writeUInt16LE(16, 34); // bits per sample
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

async function main() {
  const dir = path.join("public", "sounds");
  await mkdir(dir, { recursive: true });
  for (const sound of SOUNDS) {
    const out = path.join(dir, sound.file);
    const bytes = render(sound);
    await writeFile(out, bytes);
    console.log(`Wrote ${out} (${bytes.length.toLocaleString("en-US")} bytes)`);
  }
}

void main();
