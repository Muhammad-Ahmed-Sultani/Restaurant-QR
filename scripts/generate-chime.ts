// Writes the counter's alert sounds into public/sounds:
//   new-order.wav  the "new order" chime (K-03)
//   service.wav    a waiter/bill request or a new customer message (K-07, K-08)
//
//   npx tsx scripts/generate-chime.ts
//
// Synthesised here (no downloaded audio, no licence questions). Each note is a
// sine with quiet partials, a 6 ms fade-in to avoid clicks and an exponential
// decay. 22.05 kHz, 16-bit mono PCM.
//   * new-order: two soft bell tones a major third apart (C6 then E6), long
//     ring, about 1 second.
//   * service: two short, dry knocks on the same lower note (A5), clearly a
//     different kind of sound from the bell: shorter, percussive, no rise.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const RATE = 22_050;

type Note = { freq: number; start: number; decay: number; gain: number };
type Sound = { file: string; length: number; notes: Note[]; partials: [multiple: number, gain: number][] };

const SOUNDS: Sound[] = [
  {
    file: "new-order.wav",
    length: 1.05,
    notes: [
      { freq: 1046.5, start: 0, decay: 0.32, gain: 0.55 },
      { freq: 1318.5, start: 0.16, decay: 0.45, gain: 0.6 },
    ],
    partials: [[2, 0.18]],
  },
  {
    file: "service.wav",
    length: 0.42,
    notes: [
      { freq: 880, start: 0, decay: 0.06, gain: 0.7 },
      { freq: 880, start: 0.15, decay: 0.08, gain: 0.7 },
    ],
    partials: [
      [3, 0.3],
      [5, 0.12],
    ],
  },
];

function render({ length, notes, partials }: Sound): Buffer {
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
