// Writes public/sounds/new-order.wav: the counter's "new order" chime.
//   npx tsx scripts/generate-chime.ts
//
// Synthesised here (no downloaded audio, no licence questions): two soft bell
// tones a major third apart (C6 then E6), each a sine with a quiet octave
// partial, a 6 ms fade-in to avoid clicks and an exponential decay.
// 22.05 kHz, 16-bit mono PCM, about 1 second, about 45 KB.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const RATE = 22_050;
const LENGTH_S = 1.05;
const notes = [
  { freq: 1046.5, start: 0, decay: 0.32, gain: 0.55 },
  { freq: 1318.5, start: 0.16, decay: 0.45, gain: 0.6 },
];

const samples = new Float64Array(Math.round(RATE * LENGTH_S));
for (const note of notes) {
  const offset = Math.round(note.start * RATE);
  for (let i = offset; i < samples.length; i++) {
    const t = (i - offset) / RATE;
    const attack = Math.min(1, t / 0.006);
    const envelope = attack * Math.exp(-t / note.decay);
    const tone = Math.sin(2 * Math.PI * note.freq * t) + 0.18 * Math.sin(4 * Math.PI * note.freq * t);
    samples[i] += note.gain * envelope * tone;
  }
}

// Normalise to 80 % of full scale and fade out the last 50 ms.
const peak = samples.reduce((max, s) => Math.max(max, Math.abs(s)), 0) || 1;
const fadeStart = samples.length - Math.round(0.05 * RATE);
const pcm = Buffer.alloc(samples.length * 2);
samples.forEach((s, i) => {
  const fade = i > fadeStart ? (samples.length - i) / (samples.length - fadeStart) : 1;
  pcm.writeInt16LE(Math.round((s / peak) * 0.8 * fade * 32767), i * 2);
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

const out = path.join("public", "sounds", "new-order.wav");
mkdir(path.dirname(out), { recursive: true })
  .then(() => writeFile(out, Buffer.concat([header, pcm])))
  .then(() => console.log(`Wrote ${out} (${(44 + pcm.length).toLocaleString("en-US")} bytes)`));
