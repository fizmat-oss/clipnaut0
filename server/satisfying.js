// Original "satisfying" videos, simulated and drawn here (no footage from anyone else).
// Run as a child process:  node satisfying.js <kind> <seed> <seconds> <output.mp4>
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const W = 720, H = 640, FPS = 30;
export const KINDS = { escape: 'Ring escape', runner: 'Endless runner (fast, ADHD-style)', ring: 'Balls in a ring', plinko: 'Falling balls and pegs', wave: 'Pendulum wave', orbit: 'Spinning circles' };

const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hsl = (h, l = 0.6) => [0, 8, 4].map((n) => { const k = (n + (((h % 360) + 360) % 360) / 30) % 12; return 255 * (l - Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))); });

function disc(px, cx, cy, r, [cr, cg, cb]) {
  for (let y = Math.max(0, Math.floor(cy - r - 1)); y <= Math.min(H - 1, cy + r + 1); y++) {
    for (let x = Math.max(0, Math.floor(cx - r - 1)); x <= Math.min(W - 1, cx + r + 1); x++) {
      const a = r + 0.5 - Math.hypot(x - cx, y - cy);
      if (a <= 0) continue;
      const k = Math.min(1, a), i = (y * W + x) * 3;
      px[i] += (cr - px[i]) * k; px[i + 1] += (cg - px[i + 1]) * k; px[i + 2] += (cb - px[i + 2]) * k;
    }
  }
}
function circle(px, cx, cy, r, w, color) {
  for (let y = 0; y < H; y++) for (let x = Math.max(0, Math.floor(cx - r - w)); x < Math.min(W, cx + r + w); x++) {
    const a = w / 2 + 0.5 - Math.abs(Math.hypot(x - cx, y - cy) - r);
    if (a > 0) { const k = Math.min(1, a), i = (y * W + x) * 3; for (let c = 0; c < 3; c++) px[i + c] += (color[c] - px[i + c]) * k; }
  }
}

function rect(px, x, y, w, h, [cr, cg, cb]) {
  for (let j = Math.max(0, Math.floor(y)); j < Math.min(H, Math.ceil(y + h)); j++) for (let i = Math.max(0, Math.floor(x)); i < Math.min(W, Math.ceil(x + w)); i++) { const k = (j * W + i) * 3; px[k] = cr; px[k + 1] = cg; px[k + 2] = cb; }
}

// Each scene: step(t, hit) moves one frame (hit(0..1 pitch) = a sound) and draws on px.
const SCENES = {
  // A ball bounces inside turning rings; when it finds a ring's gap that ring shatters. Starts over in new colors.
  escape(rand) {
    const cx = W / 2, cy = H / 2, N = 22, R0 = 62, GAP = 11.6, TAU = 2 * Math.PI, HUES = [[28, 0], [44, 26], [180, 172]]; // inner and outer hue
    const radius = new Float32Array(W * H), angle = new Float32Array(W * H); // atan2 once per pixel, not per frame
    for (let i = 0; i < W * H; i++) { const x = (i % W) - cx, y = Math.floor(i / W) - cy; radius[i] = Math.hypot(x, y); angle[i] = Math.atan2(y, x); }
    const mod = (a) => ((a % TAU) + TAU) % TAU;
    let round = Math.floor(rand() * HUES.length), rings, ball, stuck, over, bits = [];
    const reset = () => {
      const [a, b] = HUES[round++ % HUES.length], start = rand() * TAU;
      rings = Array.from({ length: N }, (_, i) => ({ r: R0 + i * GAP, a: start + i * 0.05, v: 0.02 + i * 0.0006, half: 0.36, color: hsl(a + ((b - a) * i) / N, 0.62 - (0.2 * i) / N) }));
      ball = { x: cx, y: cy, vx: (rand() - 0.5) * 8, vy: -4 }; stuck = over = 0;
    };
    const shatter = (o) => {
      for (let k = 0; k < 110; k++) { const a = rand() * TAU; if (Math.abs(mod(a - o.a + Math.PI) - Math.PI) > o.half) bits.push({ x: cx + Math.cos(a) * o.r, y: cy + Math.sin(a) * o.r, vx: (rand() - 0.5) * 3, vy: (rand() - 0.5) * 3, r: 1 + rand() * 1.5, life: 1, color: o.color }); }
    };
    reset();
    return (t, hit, px) => {
      if (over && ++over > 30) reset();
      stuck++;
      for (const o of rings) o.a += o.v;
      if (rings[0] && stuck > 40) rings[0].half = Math.min(1.5, rings[0].half + 0.012); // a slow ring opens up, so a round ends well within a minute
      for (let s = 0; s < 4; s++) {
        ball.vy += 0.05; ball.x += ball.vx / 4; ball.y += ball.vy / 4;
        const o = rings[0], dx = ball.x - cx, dy = ball.y - cy, d = Math.hypot(dx, dy);
        if (!o || d + 11 < o.r) continue;
        if (Math.abs(mod(Math.atan2(dy, dx) - o.a + Math.PI) - Math.PI) < o.half) {
          shatter(rings.shift()); stuck = 0; hit(1 - rings.length / N);
          if (!rings.length) over = 1;
          continue;
        }
        const nx = dx / d, ny = dy / d, vn = ball.vx * nx + ball.vy * ny;
        ball.x = cx + nx * (o.r - 11); ball.y = cy + ny * (o.r - 11);
        if (vn <= 0) continue;
        ball.vx -= 2 * vn * nx; ball.vy -= 2 * vn * ny;
        const turn = (rand() - 0.5) * 0.5, c = Math.cos(turn), q = Math.sin(turn), k = Math.min(17, Math.max(8 + o.r / 38, Math.hypot(ball.vx, ball.vy))) / Math.hypot(ball.vx, ball.vy);
        [ball.vx, ball.vy] = [(ball.vx * c - ball.vy * q) * k, (ball.vx * q + ball.vy * c) * k];
        if (vn > 2) hit(0.25 + 0.3 * rand());
      }
      const first = N - rings.length;
      for (let i = 0; i < W * H; i++) {
        const n = Math.round((radius[i] - R0) / GAP);
        if (n < first || n >= N) continue;
        const o = rings[n - first], off = Math.abs(radius[i] - o.r), k = off < 1.5 ? 1 : Math.max(0, 0.45 - (off - 1.5) * 0.15);
        if (!k || Math.abs(mod(angle[i] - o.a + Math.PI) - Math.PI) < o.half) continue;
        for (let c = 0; c < 3; c++) px[i * 3 + c] += (o.color[c] - px[i * 3 + c]) * k;
      }
      bits = bits.filter((b) => (b.life -= 0.02) > 0 && b.y < H);
      for (const b of bits) { b.vy += 0.12; b.x += b.vx; b.y += b.vy; disc(px, b.x, b.y, b.r * b.life, b.color); }
      disc(px, ball.x, ball.y, 11, [255, 255, 255]);
    };
  },
  // Endless runner: a square jumps over blocks and grabs coins while the ground races past (the fast "keep watching" look).
  runner(rand) {
    const G = 520, S = 50, V = 9, me = { y: G - S, vy: 0 }, blocks = [], coins = [];
    let next = 1, combo = 0, n = 0;
    return (t, hit, px) => {
      n++;
      if (--next <= 0) { const h = 40 + rand() * 30; blocks.push({ x: W + 20, h }); coins.push({ x: W + 40, y: G - 150 - rand() * 40 }); next = 45 + rand() * 40; }
      const b = blocks.find((o) => o.x + 40 > 140);
      if (me.y >= G - S && b && b.x - (140 + S) < 120) { me.vy = -17; hit(0.2); }
      me.vy += 0.9; me.y = Math.min(G - S, me.y + me.vy);
      if (me.y >= G - S) { if (me.vy > 1) hit(0); me.vy = 0; }
      for (const o of blocks) o.x -= V;
      for (const c of coins) { c.x -= V; if (!c.got && Math.hypot(c.x - (140 + S / 2), c.y - (me.y + S / 2)) < 38) { c.got = true; hit(Math.min(1, combo++ / 10)); } }
      while (blocks.length && blocks[0].x < -60) blocks.shift();
      while (coins.length && coins[0].x < -60) coins.shift();
      rect(px, 0, G, W, H - G, hsl(t * 20 + 220, 0.25));
      for (let x = -((n * V) % 80); x < W; x += 80) rect(px, x, G + 24, 40, 6, hsl(t * 20 + 220, 0.4));
      for (const o of blocks) rect(px, o.x, G - o.h, 40, o.h, hsl(350 + t * 20, 0.6));
      for (const c of coins) if (!c.got) disc(px, c.x, c.y, 13, hsl(50, 0.6));
      rect(px, 140, me.y, S, S, hsl(t * 40 + 120, 0.6));
    };
  },
  ring(rand) {
    const cx = W / 2, cy = H / 2, R = 290;
    const ball = (i) => ({ x: cx + (rand() - 0.5) * 120, y: cy - 80 * rand(), vx: (rand() - 0.5) * 9, vy: 0, r: 14, h: i * 97 + rand() * 60 });
    const balls = [0, 1, 2].map(ball);
    return (t, hit, px) => {
      for (let s = 0; s < 4; s++) {
        balls.forEach((b, i) => {
          b.vy += 0.09 / 4 * 2; b.x += b.vx / 4; b.y += b.vy / 4;
          const dx = b.x - cx, dy = b.y - cy, d = Math.hypot(dx, dy);
          if (d + b.r < R - 5) return;
          const nx = dx / d, ny = dy / d, vn = b.vx * nx + b.vy * ny;
          b.x = cx + nx * (R - 5 - b.r); b.y = cy + ny * (R - 5 - b.r);
          if (vn <= 0) return;
          b.vx -= 2 * vn * nx; b.vy -= 2 * vn * ny;
          const v = Math.hypot(b.vx, b.vy), k = Math.min(11, Math.max(6, v * 1.01)) / v;
          b.vx = b.vx * k + (rand() - 0.5) * 0.6; b.vy *= k; b.h += 23; b.r += 1.2;
          if (vn > 0.8) hit((b.h % 360) / 360);
          if (b.r > 95) balls[i] = ball(i);
        });
      }
      circle(px, cx, cy, R, 6, hsl(t * 40, 0.65));
      balls.forEach((b) => { disc(px, b.x, b.y, b.r + 3, [255, 255, 255]); disc(px, b.x, b.y, b.r, hsl(b.h)); });
    };
  },
  plinko(rand) {
    const pegs = [], balls = [];
    for (let row = 0; row < 7; row++) for (let c = 0; c < 9; c++) pegs.push({ x: 40 + c * 80 + (row % 2 ? 40 : 0), y: 110 + row * 72, glow: 0 });
    let n = 0;
    return (t, hit, px) => {
      if (n++ % 9 === 0 && balls.length < 40) balls.push({ x: W / 2 + (rand() - 0.5) * 420, y: -15, vx: (rand() - 0.5) * 2, vy: 0, r: 11 + rand() * 5, h: t * 60 + rand() * 60 });
      for (let s = 0; s < 3; s++) {
        for (const b of balls) {
          b.vy += 0.09; b.x += b.vx / 3; b.y += b.vy / 3;
          if (b.x < b.r || b.x > W - b.r) { b.x = Math.min(W - b.r, Math.max(b.r, b.x)); b.vx *= -0.8; }
          for (const p of pegs) {
            const dx = b.x - p.x, dy = b.y - p.y, d = Math.hypot(dx, dy) || 0.01, m = b.r + 10;
            if (d >= m) continue;
            const nx = dx / d, ny = dy / d, vn = b.vx * nx + b.vy * ny;
            b.x = p.x + nx * m; b.y = p.y + ny * m;
            if (vn < 0) { b.vx -= 1.6 * vn * nx; b.vy -= 1.6 * vn * ny; b.vx += (rand() - 0.5) * 0.4; if (vn < -1.2) { hit(1 - p.y / H); p.glow = 1; } }
          }
        }
      }
      for (let i = balls.length - 1; i >= 0; i--) if (balls[i].y > H + 30) balls.splice(i, 1);
      for (const p of pegs) { disc(px, p.x, p.y, 10 + p.glow * 4, hsl(p.y * 0.5 + t * 30, 0.45 + p.glow * 0.35)); p.glow *= 0.85; }
      for (const b of balls) disc(px, b.x, b.y, b.r, hsl(b.h));
    };
  },
  // 16 pendulums with whole numbers of swings per minute: the pattern repeats exactly every 60 s.
  wave() {
    const last = [];
    return (t, hit, px) => {
      for (let i = 0; i < 16; i++) {
        const x = W / 2 + Math.sin((2 * Math.PI * t * (26 + i)) / 60) * 290, y = 35 + i * 38;
        if (last[i] !== undefined && (last[i] < W / 2) !== (x < W / 2)) hit(1 - i / 16);
        last[i] = x;
        disc(px, x, y, 16, hsl(i * 22 + t * 12));
      }
    };
  },
  orbit() {
    let beat = 0;
    return (t, hit, px) => {
      for (let i = 0; i < 12; i++) {
        const r = 30 + i * 23, a = (2 * Math.PI * t * (14 - i)) / 60 * 2;
        for (let k = 0; k < 3; k++) disc(px, W / 2 + Math.cos(a + k * 2.0944) * r, H / 2 + Math.sin(a + k * 2.0944) * r, 6 + i * 0.9, hsl(i * 30 + k * 40 + t * 24));
      }
      if (Math.floor(t * 3) !== beat) { beat = Math.floor(t * 3); hit((beat % 8) / 8); }
    };
  },
};

// Yields RGB frames; sounds collects { t, pitch }.
export function* frames(kind, seed, seconds, sounds = []) {
  const step = SCENES[kind](rng(seed)), px = new Uint8ClampedArray(W * H * 3), keep = kind === 'runner' ? 0 : kind === 'escape' ? 0.5 : kind === 'plinko' ? 0.72 : 0.86;
  for (let n = 0; n < seconds * FPS; n++) {
    for (let i = 0; i < px.length; i += 3) { px[i] = 10 + (px[i] - 10) * keep; px[i + 1] = 11 + (px[i + 1] - 11) * keep; px[i + 2] = 20 + (px[i + 2] - 20) * keep; }
    step(n / FPS, (pitch) => sounds.push({ t: n / FPS, pitch }), px);
    yield px;
  }
}

// Soft plucked notes on a pentatonic scale, so any mix of hits sounds pleasant.
export function wav(sounds, seconds) {
  const rate = 44100, out = new Float32Array(seconds * rate), scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
  for (const { t, pitch } of sounds) {
    const f = 261.6 * 2 ** (scale[Math.min(10, Math.floor(Math.max(0, pitch) * 11))] / 12), at = Math.floor(t * rate);
    for (let i = 0; i < rate * 0.5 && at + i < out.length; i++) out[at + i] += 0.16 * Math.sin((2 * Math.PI * f * i) / rate) * Math.exp(-i / (rate * 0.11));
  }
  const b = Buffer.alloc(44 + out.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + out.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(out.length * 2, 40);
  out.forEach((v, i) => b.writeInt16LE(Math.round(Math.tanh(v) * 32767), 44 + i * 2));
  return b;
}

async function main([kind, seed, seconds, output]) {
  if (!KINDS[kind]) throw new Error('Unknown kind');
  const ff = (args) => spawn('ffmpeg', ['-y', '-v', 'error', ...args], { stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true });
  const end = (p) => new Promise((resolve, reject) => { p.on('error', reject); p.on('close', (c) => (c ? reject(new Error(`ffmpeg ${c}`)) : resolve())); });
  const sounds = [], silent = `${output}.v.mp4`, sound = `${output}.wav`;
  const p = ff(['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-f', 'mp4', silent]);
  const closed = end(p);
  for (const px of frames(kind, +seed, +seconds, sounds)) if (!p.stdin.write(Buffer.from(px))) await new Promise((r) => p.stdin.once('drain', r));
  p.stdin.end();
  await closed;
  fs.writeFileSync(sound, wav(sounds, +seconds));
  const m = ff(['-i', silent, '-i', sound, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-f', 'mp4', output]);
  m.stdin.end();
  await end(m);
  fs.rmSync(silent); fs.rmSync(sound);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
