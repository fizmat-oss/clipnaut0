// Music library (<data folder>/music/<id>/: media + item.json): uploaded, or original loops made here (no one else's music).
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { run } from './ffmpeg.js';
import { checkId } from './voices.js';
import { MOODS } from './musicMaker.js';
import { DATA } from './paths.js';

const ROOT = path.join(DATA, 'music');
fs.mkdirSync(ROOT, { recursive: true });
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const dir = (id) => path.join(ROOT, checkId(id));
const read = (id) => JSON.parse(fs.readFileSync(path.join(dir(id), 'item.json'), 'utf8'));
const write = (x) => fs.writeFileSync(path.join(dir(x.id), 'item.json'), JSON.stringify(x));
export const moods = () => MOODS;
export const list = () => fs.readdirSync(ROOT).flatMap((id) => { try { return [read(id)]; } catch { return []; } }).sort((a, b) => b.createdAt - a.createdAt);
export const mediaPath = (id) => { const f = path.join(dir(id), 'media'); if (!fs.existsSync(f)) throw fail('That music no longer exists.', 404); return f; };
export const has = (id) => !!id && list().some((x) => x.id === id && x.status === 'done');
export function pick(id) {
  const all = list().filter((x) => x.status === 'done'), x = id === 'random' ? all[crypto.randomInt(Math.max(1, all.length))] : all.find((y) => y.id === id);
  if (!x) throw fail(id === 'random' ? 'Add some music first (Music page).' : 'The music was deleted. Choose another track.');
  return x;
}

if (!process.env.NODE_TEST_CONTEXT) for (const x of list()) if (x.status === 'working') write({ ...x, status: 'error', error: 'Interrupted: the app was restarted.' });

async function duration(file) {
  const d = +(await run('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'format=duration:stream=codec_type', '-of', 'default=nk=1:nw=1', file])).match(/audio[\s\S]*?([\d.]+)/)?.[1];
  if (!(d > 1)) throw fail('That file could not be read as music.');
  return d;
}

export async function upload(req, name) {
  const size = Number(req.headers['content-length']);
  if (!size) throw fail('No file received.');
  if (size > 100e6) throw fail('Music files can be up to 100 MB.', 413);
  const x = { id: crypto.randomUUID(), createdAt: Date.now(), name: String(name || 'Music').slice(0, 60), status: 'done' };
  fs.mkdirSync(dir(x.id));
  try {
    const raw = path.join(dir(x.id), 'raw');
    await pipeline(req, fs.createWriteStream(raw));
    await duration(raw);
    // Same loudness for every track, and no cover picture.
    await run('ffmpeg', ['-y', '-v', 'error', '-i', raw, '-vn', '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '48000', '-c:a', 'aac', '-b:a', '160k', '-f', 'mp4', path.join(dir(x.id), 'media')]);
    fs.rmSync(raw);
    write({ ...x, duration: await duration(path.join(dir(x.id), 'media')) });
    return read(x.id);
  } catch (e) {
    fs.rmSync(dir(x.id), { recursive: true, force: true });
    throw e.status === 400 ? e : fail('That file could not be read as music.');
  }
}

let queue = Promise.resolve();
export function generate(mood) {
  if (!Object.hasOwn(MOODS, mood)) throw fail('Choose a kind of music.');
  const x = { id: crypto.randomUUID(), createdAt: Date.now(), name: MOODS[mood], status: 'working', made: true };
  fs.mkdirSync(dir(x.id));
  write(x);
  queue = queue.then(async () => {
    try {
      const wav = path.join(dir(x.id), 'raw.wav');
      await run(process.execPath, [fileURLToPath(new URL('./musicMaker.js', import.meta.url)), mood, String(crypto.randomInt(1e9)), wav]);
      await run('ffmpeg', ['-y', '-v', 'error', '-i', wav, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '48000', '-c:a', 'aac', '-b:a', '160k', '-f', 'mp4', path.join(dir(x.id), 'media')]);
      fs.rmSync(wav);
      write({ ...x, status: 'done', duration: await duration(path.join(dir(x.id), 'media')) });
    } catch (e) { write({ ...x, status: 'error', error: e.message }); }
  });
  return x;
}

export function remove(id) {
  if (read(id).status === 'working') throw fail('Wait until this music is made.');
  fs.rmSync(dir(id), { recursive: true, force: true, maxRetries: 5 });
}
