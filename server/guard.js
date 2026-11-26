// Quality guard: looks at a finished video and its texts before anything is posted without a person seeing it.
import path from 'node:path';
import { run } from './ffmpeg.js';
import { probe } from './banners.js';

const grams = (t) => { const w = String(t || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean); return new Set(w.length < 3 ? w : w.slice(2).map((_, i) => `${w[i]} ${w[i + 1]} ${w[i + 2]}`)); };
// 0 = nothing in common, 1 = the same words in the same order.
export function similarity(a, b) {
  const x = grams(a), y = grams(b);
  if (!x.size || !y.size) return 0;
  let n = 0;
  for (const g of x) if (y.has(g)) n++;
  return n / Math.min(x.size, y.size);
}

// What the texts alone show. others: posts that are planned or out already.
export function textProblems(p, others, blocked = '') {
  const out = [], all = [p.title, p.description, p.tags, p.caption, p.text].join(' ').toLowerCase();
  const bad = blocked.split(/[,\n]/).map((w) => w.trim().toLowerCase()).filter(Boolean).filter((w) => new RegExp(`(^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'u').test(all));
  if (bad.length) out.push(`Uses words you blocked: ${bad.join(', ')}.`);
  const twin = others.find((o) => (p.text?.split(/\s+/).length >= 12 && similarity(p.text, o.text) > 0.5) || (p.title && p.title.toLowerCase() === o.title?.toLowerCase()));
  if (twin) out.push(`Looks the same as "${twin.title || twin.name}".`);
  if (/\b(as an ai|language model|lorem ipsum|undefined|\[insert)/i.test([p.title, p.description, p.caption].join(' '))) out.push('The texts contain something that looks like an AI mistake.');
  return out;
}

export async function check(file, p, others, blocked) {
  const out = textProblems(p, others, blocked), m = await probe(file);
  if (m.duration < 5) out.push('Shorter than 5 seconds.');
  if (m.height > m.width && m.duration > 180) out.push('Longer than 3 minutes, too long for a Short.');
  if (!m.audio) out.push('Has no sound.');
  const log = await run('ffmpeg', ['-hide_banner', '-nostats', '-v', 'info', '-i', path.basename(file), ...(m.audio ? ['-af', 'volumedetect'] : ['-an']), '-vf', 'scale=160:-2,fps=6,blackdetect=d=1.5:pix_th=0.06', '-f', 'null', '-'], { cwd: path.dirname(file), log: true });
  const black = [...log.matchAll(/black_duration:([\d.]+)/g)].reduce((s, x) => s + +x[1], 0), loud = /mean_volume: (-?[\d.]+) dB/.exec(log);
  if (black > m.duration * 0.3) out.push('A big part of the picture is black.');
  if (loud && +loud[1] < -38) out.push('Almost silent.');
  return out;
}
