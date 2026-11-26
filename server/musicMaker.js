// Original background music, composed and synthesized here from a seed.
// Run as a child process:  node musicMaker.js <mood> <seed> <output.wav>
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const MOODS = { wonder: 'Space wonder', dark: 'Dark mystery', epic: 'Epic build', chill: 'Chill beat', upbeat: 'Upbeat' };
export const RATE = 32000;

const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hz = (n) => 440 * 2 ** ((n - 69) / 12);

// Chords as scale steps; every song shifts the key and picks one progression.
const SONGS = {
  wonder: { bpm: 72, scale: [0, 2, 4, 7, 9, 11], minor: false, prog: [[0, 4, 7, 11], [9, 12, 16, 19], [5, 9, 12, 16], [7, 11, 14, 19]], pad: 0.5, bell: 0.5, drums: 0, bass: 0.3 },
  dark: { bpm: 64, minor: true, prog: [[0, 3, 7, 10], [8, 12, 15, 19], [5, 8, 12, 15], [7, 10, 14, 17]], pad: 0.65, bell: 0.18, drums: 0.12, bass: 0.55 },
  epic: { bpm: 96, minor: true, prog: [[0, 3, 7, 12], [8, 12, 15, 20], [3, 7, 10, 15], [10, 14, 17, 22]], pad: 0.5, bell: 0.2, drums: 0.7, bass: 0.6, stab: 0.5 },
  chill: { bpm: 80, minor: false, prog: [[0, 4, 7, 11], [9, 12, 16, 19], [2, 5, 9, 12], [7, 11, 14, 17]], pad: 0.35, bell: 0.35, drums: 0.5, bass: 0.5, swing: 0.16 },
  upbeat: { bpm: 116, minor: false, prog: [[0, 4, 7, 12], [7, 11, 14, 19], [9, 12, 16, 21], [5, 9, 12, 17]], pad: 0.3, bell: 0.4, drums: 0.75, bass: 0.55, stab: 0.4 },
};

export function compose(mood, seed) {
  const s = SONGS[mood], rand = rng(seed), beat = 60 / s.bpm, bars = 16, total = Math.floor(bars * 4 * beat * RATE);
  const L = new Float32Array(total), R = new Float32Array(total), key = 45 + Math.floor(rand() * 7), turn = Math.floor(rand() * s.prog.length);
  // Everything wraps around the end, so the loop has no seam.
  const add = (i, v, pan) => { const k = ((i % total) + total) % total; L[k] += v * (1 - Math.max(0, pan)); R[k] += v * (1 + Math.min(0, pan)); };
  const note = (t, n, len, gain, voice, pan = 0) => {
    const f = hz(n), at = Math.floor(t * RATE), N = Math.floor(len * RATE), det = 1 + (rand() - 0.5) * 0.004;
    for (let i = 0; i < N; i++) {
      const x = i / RATE, w = 2 * Math.PI * f * x;
      let v;
      if (voice === 'pad') { const e = Math.min(1, x / 0.9) * Math.min(1, (len - x) / 1.2); v = e * (Math.sin(w) + 0.5 * Math.sin(w * det * 2) + 0.25 * Math.sin(w * det * 3 + Math.sin(x * 0.7)) + 0.6 * Math.sin(w * det)); }
      else if (voice === 'bell') v = Math.exp(-x * 2.6) * (Math.sin(w) + 0.35 * Math.sin(w * 2.76) * Math.exp(-x * 5) + 0.2 * Math.sin(w * 5.4) * Math.exp(-x * 9)) * Math.min(1, x / 0.004);
      else if (voice === 'bass') v = Math.min(1, x / 0.01) * Math.min(1, (len - x) / 0.05) * Math.exp(-x * 0.9) * (Math.sin(w) + 0.3 * Math.sin(2 * w) + 0.12 * Math.sin(3 * w));
      else { const e = Math.exp(-x * 7) * Math.min(1, x / 0.005); v = e * (Math.sin(w) + 0.5 * Math.sin(2 * w) + 0.3 * Math.sin(3 * w) + 0.2 * Math.sin(4 * w)); }
      add(at + i, v * gain, pan);
    }
  };
  const kick = (t, g) => { const at = Math.floor(t * RATE); for (let i = 0; i < RATE * 0.32; i++) { const x = i / RATE; add(at + i, g * Math.exp(-x * 11) * Math.sin(2 * Math.PI * (48 * x + 9 * (1 - Math.exp(-x * 28)))), 0); } };
  const noise = (t, g, decay, high, pan) => { const at = Math.floor(t * RATE); let last = 0; for (let i = 0; i < RATE * Math.min(0.5, 6 / decay); i++) { const n = rand() * 2 - 1, v = high ? n - last : n; last = n; add(at + i, g * v * Math.exp((-i / RATE) * decay), pan); } };

  for (let bar = 0; bar < bars; bar++) {
    const t = bar * 4 * beat, chord = s.prog[(Math.floor(bar / 2) + turn) % s.prog.length], part = bar < 4 ? 0.55 : bar < 12 ? 1 : 0.8;
    if (bar % 2 === 0) chord.forEach((n, i) => note(t - 0.3, key + 12 + n, 8 * beat + 1.2, 0.06 * s.pad, 'pad', (i - 1.5) * 0.35));
    note(t, key - 12 + chord[0] + 12, 4 * beat * 0.95, 0.22 * s.bass, 'bass');
    if (s.stab && part === 1) for (const b of [0, 1.5, 3]) note(t + b * beat, key + chord[0], beat * 0.5, 0.12 * s.stab, 'bass');
    // A sparse tune on chord notes; the same shape comes back every four bars.
    const tune = rng(seed + (bar % 4) * 101 + 7);
    for (let e = 0; e < 8; e++) if (tune() < 0.42 * part) note(t + (e + (e % 2 ? s.swing || 0 : 0)) * beat / 2, key + 24 + chord[Math.floor(tune() * chord.length)] + (tune() < 0.2 ? 12 : 0), 1.8, 0.1 * s.bell, 'bell', tune() * 1.2 - 0.6);
    if (s.drums && part > 0.6) {
      for (let b = 0; b < 4; b++) {
        if (b % 2 === 0 || s.bpm > 110) kick(t + b * beat, 0.5 * s.drums);
        if (b % 2 === 1) noise(t + b * beat, 0.16 * s.drums, 16, false, 0.1);
        for (let h = 0; h < 2; h++) noise(t + (b + h * 0.5 + (h ? (s.swing || 0) / 2 : 0)) * beat, 0.035 * s.drums, 45, true, h ? 0.4 : -0.4);
      }
      if (bar % 8 === 7) noise(t + 3 * beat, 0.1 * s.drums, 5, true, 0);
    }
  }
  // A short echo gives it space.
  const d = Math.floor(beat * 0.75 * RATE), out = [new Float32Array(total), new Float32Array(total)];
  for (let i = 0; i < total; i++) {
    const a = (i - d + total) % total, b = (i - 2 * d + 2 * total) % total;
    out[0][i] = L[i] + 0.28 * R[a] + 0.12 * L[b];
    out[1][i] = R[i] + 0.28 * L[a] + 0.12 * R[b];
  }
  return out;
}

export function wav([l, r]) {
  const n = l.length, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { b.writeInt16LE(Math.round(Math.tanh(l[i] * 1.4) * 30000), 44 + i * 4); b.writeInt16LE(Math.round(Math.tanh(r[i] * 1.4) * 30000), 46 + i * 4); }
  return b;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [mood, seed, output] = process.argv.slice(2);
  if (!SONGS[mood]) { console.error('Unknown mood'); process.exit(1); }
  fs.writeFileSync(output, wav(compose(mood, +seed)));
}
