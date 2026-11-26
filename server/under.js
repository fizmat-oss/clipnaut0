// Second videos for split-screen clips (<data folder>/under/<id>/: media + item.json): uploaded or generated.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { run } from './ffmpeg.js';
import { checkId } from './voices.js';
import { probe } from './banners.js';
import { KINDS } from './satisfying.js';
import { DATA } from './paths.js';

const ROOT = path.join(DATA, 'under');
fs.mkdirSync(ROOT, { recursive: true });
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const dir = (id) => path.join(ROOT, checkId(id));
const write = (x) => fs.writeFileSync(path.join(dir(x.id), 'item.json'), JSON.stringify(x));
const read = (id) => JSON.parse(fs.readFileSync(path.join(dir(id), 'item.json'), 'utf8'));
export const kinds = () => KINDS;
export const mediaPath = (id) => { const f = path.join(dir(id), 'media'); if (!fs.existsSync(f)) throw fail('That video no longer exists.', 404); return f; };
export const list = () => fs.readdirSync(ROOT).flatMap((id) => { try { return [read(id)]; } catch { return []; } }).sort((a, b) => b.createdAt - a.createdAt);

// Generation interrupted by a restart never finishes.
if (!process.env.NODE_TEST_CONTEXT) for (const x of list()) if (x.status === 'working') write({ ...x, status: 'error', error: 'Interrupted: the app was restarted.' });

export async function upload(req, name) {
  const size = Number(req.headers['content-length']);
  if (!size) throw fail('No video file received.');
  if (size > 2e9) throw fail('These videos can be up to 2 GB.', 413);
  const x = { id: crypto.randomUUID(), createdAt: Date.now(), name: String(name || 'Video').slice(0, 60), status: 'done' };
  fs.mkdirSync(dir(x.id));
  try {
    await pipeline(req, fs.createWriteStream(path.join(dir(x.id), 'media')));
    const m = await probe(path.join(dir(x.id), 'media'));
    if (m.duration < 1) throw fail('That video is too short.');
    Object.assign(x, { duration: m.duration, audio: m.audio });
    write(x);
    return x;
  } catch (e) {
    fs.rmSync(dir(x.id), { recursive: true, force: true });
    throw e.status === 400 ? e : fail('That file could not be read as a video.');
  }
}

let queue = Promise.resolve(); // one at a time: it uses a whole CPU core
export function generate(kind) {
  if (!Object.hasOwn(KINDS, kind)) throw fail('Choose a kind of video.');
  const x = { id: crypto.randomUUID(), createdAt: Date.now(), name: KINDS[kind], status: 'working', duration: 60, audio: true };
  fs.mkdirSync(dir(x.id));
  write(x);
  queue = queue.then(async () => {
    try {
      await run(process.execPath, [fileURLToPath(new URL('./satisfying.js', import.meta.url)), kind, String(crypto.randomInt(1e9)), '60', path.join(dir(x.id), 'media')]);
      write({ ...x, status: 'done' });
    } catch (e) { write({ ...x, status: 'error', error: e.message }); }
  });
  return x;
}

export function remove(id) {
  if (read(id).status === 'working') throw fail('Wait until this video is made.');
  fs.rmSync(dir(id), { recursive: true, force: true, maxRetries: 5 });
}

const num = (v, min, max, d) => (v !== '' && v != null && Number.isFinite(+v) ? Math.min(max, Math.max(min, +v)) : d);
// { id | 'random', share: % of the height for the main video, place: where the second video goes, volume } or null
export function cleanUnder(s) {
  if (!s?.id) return null;
  if (s.id !== 'random') { const x = list().find((y) => y.id === s.id); if (!x || x.status !== 'done') throw fail('Choose a finished second video.'); }
  else if (!list().some((x) => x.status === 'done')) throw fail('Add a second video first (Split videos page).');
  return { id: s.id, share: num(s.share, 30, 70, 50), place: s.place === 'top' ? 'top' : 'bottom', volume: num(s.volume, 0, 100, 0) };
}

// Input 0 = main video, input 1 = second video. Ends at [v] (before subtitles) and, when there is sound, [a].
export function underGraph(u, format, { mainAudio, underAudio }) {
  const h = 2 * Math.round((1920 * u.share) / 200), fill = (H, at = '') => `scale=1080:${H}:force_original_aspect_ratio=increase,crop=1080:${H}${at},setsar=1`;
  const at = { left: ':0:0', right: ':in_w-out_w:0' }[format] || '';
  const main = ['crop', 'left', 'right', 'zoom'].includes(format) ? `[0:v]${fill(h, at)}[m]`
    : `[0:v]split[a0][b0];[a0]${fill(h)},boxblur=20:2,eq=brightness=-0.14[bg];[b0]scale=1080:${h}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[m]`;
  const g = [main, `[1:v]fps=30,${fill(1920 - h)}[u]`, `${u.place === 'top' ? '[u][m]' : '[m][u]'}vstack`];
  const loud = 'loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000', mix = u.volume > 0 && underAudio;
  const audio = [];
  if (mainAudio) audio.push(`[0:a]${loud}${mix ? '[am]' : '[a]'}`);
  if (mix) audio.push(`[1:a]aresample=48000,volume=${u.volume / 100}${mainAudio ? '[au]' : '[a]'}`);
  if (mix && mainAudio) audio.push('[am][au]amix=inputs=2:duration=first:normalize=0[a]');
  return { video: g.join(';'), audio: audio.join(';') };
}

export function pick(u, seconds) {
  const all = list().filter((x) => x.status === 'done'), x = u.id === 'random' ? all[crypto.randomInt(Math.max(1, all.length))] : all.find((y) => y.id === u.id);
  if (!x) throw fail('The second video was deleted. Choose another one.');
  return { ...x, file: mediaPath(x.id), from: Math.random() * Math.max(0, x.duration - seconds) };
}
