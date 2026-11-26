// Shorts maker: long video -> transcript (VoiceStudio's local Whisper) + voice loudness (ffmpeg)
// -> AI picks the best moments -> ffmpeg cuts each one, reframes it and burns in styled word-by-word subtitles.
// Each job lives in <data folder>/shorts/<id>/ (source video, transcript, job.json, clip-N.mp4).
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { ask } from './ai.js';
import { vs, multipart, checkId } from './voices.js';
import { run } from './ffmpeg.js';
import * as banners from './banners.js';
import * as pc from './peakcut.js';
import * as under from './under.js';
import * as fx from './effects.js';
import * as studio from './studio.js';
import { alignWords } from './align.js';
import { DATA } from './paths.js';

const ROOT = path.join(DATA, 'shorts');
fs.mkdirSync(ROOT, { recursive: true });
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const dir = (id) => path.join(ROOT, checkId(id));
const readJob = (id) => JSON.parse(fs.readFileSync(path.join(dir(id), 'job.json'), 'utf8'));
const writeJob = (job) => fs.writeFileSync(path.join(dir(job.id), 'job.json'), JSON.stringify(job, null, 2));
const update = (id, patch) => { const job = { ...readJob(id), ...patch }; writeJob(job); return job; };

// ---------- subtitle style (validated: it comes from the browser) ----------
const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : d);
const num = (v, min, max, d) => (Number.isFinite(+v) ? Math.min(max, Math.max(min, +v)) : d);
export function cleanStyle(s = {}) {
  return {
    font: /^[\w .-]{1,50}$/.test(s.font || '') ? s.font : 'Arial Black',
    size: num(s.size, 30, 200, 90),
    color: hex(s.color, '#ffffff'),
    highlight: hex(s.highlight, '#ffe600'),
    outline: hex(s.outline, '#000000'),
    outlineWidth: num(s.outlineWidth, 0, 20, 6),
    shadow: num(s.shadow, 0, 10, 2),
    position: ['bottom', 'middle', 'top'].includes(s.position) ? s.position : 'middle',
    wordsPerLine: Math.round(num(s.wordsPerLine, 1, 8, 3)),
    uppercase: s.uppercase !== false,
    animation: ['highlight', 'pop', 'none'].includes(s.animation) ? s.animation : 'pop',
    box: !!s.box,
  };
}

const assColor = (h, alpha = '00') => `&H${alpha}${h.slice(5, 7)}${h.slice(3, 5)}${h.slice(1, 3)}`.toUpperCase();
const assTime = (t) => {
  const cs = Math.max(0, Math.round(t * 100));
  return `${Math.floor(cs / 360000)}:${String(Math.floor(cs / 6000) % 60).padStart(2, '0')}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
};
const assText = (w) => w.replace(/[{}\\]/g, '').replace(/\s+/g, ' ');

// words: [{ word, start, end }] with times relative to the clip start. Returns an .ass file.
// hook: { text, seconds (null = whole clip), top (px, kept clear for the facecam) }
export function buildAss(words, style, { w, h }, { strong = [], hook = null } = {}) {
  const s = cleanStyle(style);
  const scale = h / 1920;
  const align = { bottom: 2, middle: 5, top: 8 }[s.position];
  const marginV = Math.round(h * (s.position === 'bottom' ? 0.2 : 0.12)); // keep clear of the Shorts UI at the bottom
  const head = `[Script Info]
ScriptType: v4.00+
PlayResX: ${w}
PlayResY: ${h}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Main,${s.font},${Math.round(s.size * scale)},${assColor(s.color)},${assColor(s.color)},${s.box ? '&H60000000' : assColor(s.outline)},&H80000000,-1,0,0,0,100,100,0,0,${s.box ? 3 : 1},${s.box ? Math.round(14 * scale) : s.outlineWidth * scale},${s.shadow * scale},${align},${Math.round(60 * scale)},${Math.round(60 * scale)},${marginV},1
Style: Hook,Poppins ExtraBold,${Math.round(78 * scale)},&H00140F0E,&H00140F0E,&H00FFFFFF,&H00FFFFFF,0,0,0,0,100,100,0,0,3,${Math.round(16 * scale)},0,8,${Math.round(90 * scale)},${Math.round(90 * scale)},${Math.round(Math.max(hook?.top || 0, h * (s.position === 'top' ? 0.24 : 0.13)))},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const clean = words.map((x) => ({ ...x, word: assText(s.uppercase ? x.word.toUpperCase() : x.word).trim() })).filter((x) => x.word);
  // Group into lines of N words, also breaking after sentence ends.
  const lines = [];
  let cur = [];
  for (const x of clean) {
    if (cur.length && x.start - cur.at(-1).end > 0.45) { lines.push(cur); cur = []; }
    cur.push(x);
    if (cur.length >= s.wordsPerLine || /[.!?]$/.test(x.word)) { lines.push(cur); cur = []; }
  }
  if (cur.length) lines.push(cur);

  const events = [];
  const bare = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');
  const strongSet = new Set(strong.map(bare));
  const plain = (x) => (strongSet.has(bare(x.word)) ? `{\\c${assColor(s.highlight)}}${x.word}{\\c${assColor(s.color)}}` : x.word);
  const ev = (a, b, text) => b > a && events.push(`Dialogue: 0,${assTime(a)},${assTime(b)},Main,,0,0,0,,${text}`);
  lines.forEach((line, li) => {
    const next = lines[li + 1];
    const lineEnd = Math.min(next ? next[0].start : Infinity, line.at(-1).end + 0.4);
    if (s.animation === 'none') return ev(line[0].start, lineEnd, line.map(plain).join(' '));
    const on = `{\\c${assColor(s.highlight)}${s.animation === 'pop' ? '\\fscx112\\fscy112' : ''}}`;
    const off = `{\\c${assColor(s.color)}\\fscx100\\fscy100}`;
    line.forEach((x, i) => ev(i ? x.start : line[0].start, i < line.length - 1 ? line[i + 1].start : lineEnd,
      line.map((y, j) => (j === i ? on + y.word + off : plain(y))).join(' ')));
  });
  if (hook?.text) {
    const t = assText(hook.text), mid = t.length > 16 ? t.lastIndexOf(' ', Math.ceil(t.length / 2) + 2) : -1;
    events.push(`Dialogue: 2,${assTime(0)},${assTime(hook.seconds || 3600)},Hook,,0,0,0,,{\\fad(160,160)}${mid > 0 ? `${t.slice(0, mid)}\\N${t.slice(mid + 1)}` : t}`);
  }
  return head + events.join('\n') + '\n';
}

// ---------- ffmpeg ----------
async function probe(file) {
  const j = JSON.parse(await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', file]));
  const v = j.streams?.[0];
  if (!v) throw fail('That file has no video track.');
  return { duration: +j.format.duration, width: v.width, height: v.height };
}

// Loudness of the voice, one RMS dB value per second.
async function loudness(audio) {
  const out = await run('ffmpeg', ['-hide_banner', '-i', audio, '-af',
    'aresample=16000,asetnsamples=n=16000,astats=metadata=1:reset=1,ametadata=mode=print:key=lavfi.astats.Overall.RMS_level:file=-', '-f', 'null', '-']);
  return [...out.matchAll(/RMS_level=(\S+)/g)].map((m) => (Number.isFinite(+m[1]) ? +m[1] : -90));
}

// ---------- speech to text (VoiceStudio, OpenAI-compatible endpoint) ----------
// Cut points near every 60 s, each in the quietest second nearby so words are not split.
export function cutPoints(db) {
  const cuts = [0];
  while (db.length - cuts.at(-1) > 75) {
    const from = cuts.at(-1) + 45, near = db.slice(from, from + 30);
    cuts.push(from + near.indexOf(Math.min(...near)));
  }
  return [...cuts, null]; // null = to the end
}

// Aligners leave numbers and symbols untimed: puts those words back, sharing the gap between timed neighbours.
export function fillUntimed(segments, timed) {
  let p = 0;
  const out = segments.flatMap((s) => {
    const row = s.text.split(/\s+/).map((word) => (timed[p]?.word === word ? timed[p++] : { word }));
    for (let i = 0; i < row.length; i++) {
      if (row[i].start !== undefined) continue;
      let j = i;
      while (j < row.length && row[j].start === undefined) j++;
      const from = i ? row[i - 1].end : s.start, to = Math.max(from, row[j]?.start ?? s.end), step = (to - from) / (j - i);
      for (let k = i; k < j; k++) row[k] = { word: row[k].word, start: from + (k - i) * step, end: from + (k - i + 1) * step };
    }
    return row;
  });
  return p === timed.length ? out : timed; // text and timings disagree (e.g. languages without spaces): trust the timings
}

// VoiceStudio abandons any request after 5 minutes, so long audio goes in pieces.
async function transcribe(audio, language, db, onProgress) {
  const cuts = cutPoints(db), all = { segments: [], words: [] };
  for (let i = 0; i < cuts.length - 1; i++) {
    onProgress(`${i + 1}/${cuts.length - 1}`);
    const part = path.join(path.dirname(audio), 'part.mp3'), at = cuts[i];
    await run('ffmpeg', ['-y', '-hide_banner', '-ss', String(at), ...(cuts[i + 1] ? ['-t', String(cuts[i + 1] - at)] : []), '-i', audio, '-b:a', '48k', part]);
    const t = await transcribePart(part, language);
    const shift = (x) => ({ ...x, start: x.start + at, end: x.end + at });
    all.segments.push(...t.segments.map(shift));
    all.words.push(...t.words.map(shift));
  }
  return all;
}

async function transcribePart(audio, language) {
  const res = await vs('POST', '/v1/audio/transcriptions', multipart({
    file: { filename: 'audio.mp3', type: 'audio/mpeg', data: fs.readFileSync(audio) },
    response_format: 'verbose_json', 'timestamp_granularities[]': 'word', language: language || null,
  })).catch((e) => {
    if (/asr_model_missing|No speech-to-text model/.test(e.message)) {
      throw fail('VoiceStudio has no speech-to-text model yet. In VoiceStudio open Model Catalogue → speech-to-text and download a Whisper model (Large-v3 Turbo is a good choice), then try again.', 503);
    }
    throw e;
  });
  const t = JSON.parse(res.body);
  const segments = (t.segments || []).map((s) => ({ start: +s.start, end: +s.end, text: String(s.text || '').trim() })).filter((s) => s.text);
  const timed = (t.words || []).map((w) => ({ word: String(w.word || '').trim(), start: +w.start, end: +w.end })).filter((w) => w.word && w.end >= w.start);
  return { segments, words: fillUntimed(segments, timed), language: t.language };
}

// Whisper answers with a code ("es") or a name ("spanish").
const NAMES = { english: 'en', spanish: 'es', russian: 'ru', armenian: 'hy', german: 'de', french: 'fr', portuguese: 'pt', italian: 'it', hindi: 'hi', arabic: 'ar', turkish: 'tr', ukrainian: 'uk', japanese: 'ja', korean: 'ko', chinese: 'zh', indonesian: 'id', urdu: 'ur', bengali: 'bn', tamil: 'ta', telugu: 'te' };
export const languageCode = (l) => { const x = String(l || '').toLowerCase(); return NAMES[x] || (/^[a-z]{2}$/.test(x) ? x : x.slice(0, 2)); };
export const LANGUAGE_NAMES = Object.fromEntries(Object.entries(NAMES).map(([n, c]) => [c, n[0].toUpperCase() + n.slice(1)]));

// The language actually spoken: one minute from the middle, heard without being told.
async function spokenLanguage(audio, duration, d) {
  const part = path.join(d, 'probe.mp3');
  try {
    await run('ffmpeg', ['-y', '-hide_banner', '-ss', String(Math.max(0, duration / 2 - 30)), '-t', '60', '-i', audio, '-b:a', '48k', part]);
    return languageCode((await transcribePart(part, null)).language);
  } finally { tryRemove(part); }
}

// ---------- choosing moments ----------
// Models often ignore the length rule: grows a pick by whole sentences (forward, then back) or trims it.
function fitLength({ start, end }, segments, minLen, maxLen) {
  let a = segments.findIndex((s) => s.end > start + 0.2);
  let b = segments.findLastIndex((s) => s.start < end - 0.2);
  if (a < 0 || b < a) return { start, end };
  const len = (i, j) => segments[j].end - segments[i].start;
  while (b > a && len(a, b) > maxLen) b--;
  while (len(a, b) < minLen && b + 1 < segments.length && len(a, b + 1) <= maxLen) b++;
  while (len(a, b) < minLen && a > 0 && len(a - 1, b) <= maxLen) a--;
  return { start: segments[a].start, end: segments[b].end };
}

// Snaps AI-chosen times to sentences and words, drops overlaps and bad lengths, best first.
export function snapClips(raw, segments, words, { duration, minLen, maxLen }) {
  const picked = [], stops = pc.sentenceEnds(words);
  for (const r of [...raw].sort((a, b) => b.score - a.score)) {
    const c = { ...r, ...fitLength(r, segments, minLen, maxLen) };
    // A clip that stops mid-sentence feels cut off: finish the sentence if it fits.
    const stop = stops.find((t) => t >= c.end - 0.3);
    if (stop && stop - c.end <= 12 && stop - c.start <= maxLen) c.end = stop;
    const first = words.find((w) => w.start >= c.start - 0.5);
    const last = words.findLast((w) => w.end <= c.end + 0.2);
    if (!first || !last) continue;
    const next = words.find((w) => w.start > last.end - 0.01)?.start ?? duration; // a short breath, never into the next sentence
    const start = Math.max(0, first.start - 0.15), end = Math.min(duration, last.end + Math.min(0.35, Math.max(0.08, next - last.end - 0.05)));
    if (end - start < minLen * 0.6 || end - start > maxLen * 1.25) continue;
    if (picked.some((p) => start < p.end && end > p.start)) continue;
    picked.push({ start, end, ...pc.tidy(c) });
  }
  return picked;
}

// ---------- rendering ----------
const FONTS = path.join(ROOT, 'fonts');
if (!fs.existsSync(FONTS)) fs.cpSync(new URL('../third_party/peakcut/fonts', import.meta.url), FONTS, { recursive: true });

// Every render gets its own file: Windows refuses to replace one that a browser is still playing.
const clipName = (i, version) => `clip-${i}-${version}.mp4`;
const tryRemove = (file) => { try { fs.rmSync(file, { force: true }); } catch { /* in use: goes away with the job */ } };

// The words said in a clip. clip.text: corrected subtitles, put on the times of what was heard.
function spoken(c, words) {
  const heard = words.filter((w) => w.start >= c.start - 0.05 && w.end <= c.end + 0.05);
  return c.text ? alignWords(c.text, heard, heard[0]?.start ?? c.start, heard.at(-1)?.end ?? c.end) : heard;
}

async function renderClip(job, i, words, style, banner, version) {
  const c = job.clips[i], d = dir(job.id);
  const size = job.format === 'original' && !job.under ? { w: job.width, h: job.height } : { w: 1080, h: 1920 };
  let inside = spoken(c, words).map((w) => ({ ...w, start: w.start - c.start, end: w.end - c.start }));
  let input = 'source', from = c.start, seconds = c.end - c.start;
  if (fx.needsCut(job.fx)) {
    const gameplay = job.format === 'gameplay' && !job.under; // the webcam box would no longer fit a zoomed picture
    ({ words: inside, seconds } = await fx.cut('source', { start: c.start, seconds, words: inside, fx: { ...job.fx, zoom: job.fx.zoom && !gameplay }, width: job.width, height: job.height }, d));
    input = 'cut.mkv'; from = 0;
  }
  fs.writeFileSync(path.join(d, `clip-${i}.ass`), buildAss(inside, style, size, {
    strong: c.highlight,
    hook: c.hook && job.hook !== 'off' ? { text: c.hook, seconds: job.hook === 'start' ? 3 : null, top: job.format === 'gameplay' && job.facecam && !job.under ? pc.PIP.margin + pc.PIP.w * job.facecam.h / job.facecam.w + 40 : 0 } : null,
  }));
  // Relative .ass path + cwd: Windows drive colons break ffmpeg filter arguments.
  const second = job.under && under.pick(job.under, seconds);
  const g = second ? under.underGraph(job.under, job.format, { mainAudio: (await banners.probe(path.join(d, input))).audio, underAudio: second.audio })
    : { video: pc.LAYOUTS[job.format](job.facecam) };
  await run('ffmpeg', ['-y', '-hide_banner', '-ss', from.toFixed(2), '-i', input, ...(second ? ['-stream_loop', '-1', '-ss', second.from.toFixed(2), '-i', second.file] : []), '-t', seconds.toFixed(2),
    '-filter_complex', `${g.video},ass=clip-${i}.ass:fontsdir=../fonts${job.fx?.bar ? `[sub]${fx.barGraph(job.fx, seconds, size)}` : '[v]'}${g.audio ? `;${g.audio}` : ''}`, '-map', '[v]',
    ...(second ? (g.audio ? ['-map', '[a]'] : []) : ['-map', '0:a?', '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11']), '-ar', '48000',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart',
    'rendering.mp4'], { cwd: d });
  let file = 'rendering.mp4';
  if (banner) { await banners.apply(banner, file, 'rendering-banner.mp4', d); file = 'rendering-banner.mp4'; }
  if (job.fx?.music) { await fx.addMusic(file, 'rendering-music.mp4', job.fx, d); file = 'rendering-music.mp4'; }
  fs.renameSync(path.join(d, file), path.join(d, clipName(i, version)));
  for (const f of ['cut.mkv', 'rendering.mp4', 'rendering-banner.mp4']) tryRemove(path.join(d, f));
}

async function renderAll(id, style, banner) {
  const words = JSON.parse(fs.readFileSync(path.join(dir(id), 'transcript.json'), 'utf8')).words;
  let job = update(id, { status: 'rendering', step: `Cutting clips and adding subtitles${banner ? ' and banner' : ''}`, style, banner });
  if (job.format === 'gameplay' && !job.under && job.facecam === undefined) job = update(id, { facecam: await pc.detectFacecam(dir(id), job) });
  for (let i = 0; i < job.clips.length; i++) {
    job = update(id, { progress: `${i + 1}/${job.clips.length}` });
    const version = Date.now(), old = job.clips[i].version;
    await renderClip(job, i, words, style, banner, version);
    job.clips[i] = { ...job.clips[i], version };
    job = update(id, { clips: job.clips });
    tryRemove(path.join(dir(id), clipName(i, old)));
    tryRemove(path.join(dir(id), `clip-${i}.mp4`)); // name used by older versions
  }
  update(id, { status: 'done', step: '', progress: '' });
}

async function makeStudio(id) {
  const step = (text, progress = '') => update(id, { status: 'making', step: text, progress });
  const timedWords = async (file, language) => (await transcribe(file, language, await loudness(file), () => {})).words;
  const out = await studio.make(readJob(id), dir(id), { step, timedWords, keep: (x) => update(id, x) });
  const job = update(id, { ...(await probe(path.join(dir(id), 'source'))), ...out, progress: '' });
  await renderAll(id, job.style, job.banner);
}

async function makeShorts(id) {
  let job = readJob(id);
  if (job.made) return makeStudio(id);
  const d = dir(id), started = Date.now();
  if (job.url) {
    update(id, { status: 'downloading', step: 'Downloading the video' });
    const title = await pc.download(job.url, d);
    job = update(id, { name: (title || job.name).slice(0, 120) });
  }
  const meta = await probe(path.join(d, 'source'));
  job = update(id, { ...meta, status: 'transcribing', step: 'Listening: turning speech into text (this takes a while on a CPU)' });
  await run('ffmpeg', ['-y', '-hide_banner', '-i', path.join(d, 'source'), '-vn', '-ac', '1', '-ar', '16000', '-b:a', '48k', path.join(d, 'audio.mp3')]);
  // Automations only want videos in their language; checked before the long listening starts.
  if (job.strictLanguage && job.language) {
    update(id, { step: 'Checking the language' });
    const heard = await spokenLanguage(path.join(d, 'audio.mp3'), meta.duration, d);
    if (heard && heard !== job.language) throw fail(`This video is in ${LANGUAGE_NAMES[heard] || heard}, not ${LANGUAGE_NAMES[job.language] || job.language}. Skipped.`);
  }
  const db = await loudness(path.join(d, 'audio.mp3'));
  const t = await transcribe(path.join(d, 'audio.mp3'), job.language, db, (progress) => update(id, { progress }));
  if (!t.words.length) throw fail('No speech was found in this video.');
  fs.writeFileSync(path.join(d, 'transcript.json'), JSON.stringify(t));

  job = update(id, { status: 'choosing', step: 'AI is finding the best moments', progress: '', transcribeSeconds: Math.round((Date.now() - started) / 1000) });
  // Read in 15-minute windows, so long videos are covered to the end.
  const lines = pc.makeLines(t.words, pc.loudZ(db)), parts = pc.windows(job.duration), found = [];
  const perWindow = Math.min(14, Math.ceil((job.count + 4) * 1.5 / parts.length));
  let problem = '';
  for (const [i, [a, b]] of parts.entries()) {
    const chunk = lines.filter((l) => l.start >= a && l.start < b);
    if (!chunk.length || (chunk.length < 3 && parts.length > 1)) continue;
    update(id, { progress: parts.length > 1 ? `${i + 1}/${parts.length}` : '' });
    try { found.push(...(await ask({ schema: pc.Moments, task: pc.pickTask(job, perWindow) }, pc.formatLines(chunk), { strong: true })).clips); } catch (e) { problem = e.message; }
  }
  const note = problem && (found.length ? `Part of the video was skipped: ${problem}` : `The AI was unavailable (${problem}), so clips were picked by loudness only.`);
  const clips = found.length || !problem ? found : pc.loudestMoments(db, t.words, job.count, job);
  const picked = snapClips(clips, lines, t.words, job).slice(0, job.count);
  if (!picked.length) throw fail('The AI could not find a good moment of the requested length. Try a shorter clip length.');
  update(id, { clips: picked, note });
  await renderAll(id, job.style, job.banner);
}

// ---------- jobs ----------
let queue = Promise.resolve(); // one job at a time: transcription and encoding already use the whole CPU
const enqueue = (id, fn) => {
  queue = queue.then(fn).catch((e) => update(id, { status: 'error', step: '', error: e.message }));
};

// Jobs that were mid-way when the app stopped will never finish. Not under `npm test`: it would mark the running site's jobs.
for (const id of globalThis.process.env.NODE_TEST_CONTEXT ? [] : fs.readdirSync(ROOT)) {
  try {
    const j = readJob(id);
    if (!['done', 'error'].includes(j.status)) update(id, { status: 'error', step: '', error: 'Interrupted: the app was restarted. Delete it and upload again.' });
  } catch (e) {
    // Left over from a delete while a clip was playing.
    if (e.code === 'ENOENT' && /^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(id)) { try { fs.rmSync(path.join(ROOT, id), { recursive: true, force: true }); } catch { /* still in use */ } }
  }
}

export function list() {
  return fs.readdirSync(ROOT).flatMap((id) => { try { return [readJob(id)]; } catch { return []; } }).sort((a, b) => b.createdAt - a.createdAt);
}

const hookMode = (v) => (['off', 'start', 'all'].includes(v) ? v : 'all');
const layout = (v) => (Object.hasOwn(pc.LAYOUTS, v) ? v : 'blur');

function newJob(p) {
  const minLen = Math.round(num(p.get('minLen'), 5, 120, 20));
  const job = {
    id: crypto.randomUUID(), createdAt: Date.now(), status: 'uploading', step: 'Receiving video',
    name: (p.get('name') || 'Video').slice(0, 120), count: Math.round(num(p.get('count'), 1, 10, 6)),
    minLen, maxLen: Math.round(num(p.get('maxLen'), minLen + 5, 180, 60)),
    format: layout(p.get('format')), hook: hookMode(p.get('hook')),
    language: /^[a-z]{2}$/.test(p.get('language') || '') ? p.get('language') : null,
    style: cleanStyle(JSON.parse(p.get('style') || '{}')), clips: [],
    banner: p.get('banner') ? banners.get(p.get('banner')) : null,
    under: under.cleanUnder(JSON.parse(p.get('under') || 'null')),
    fx: fx.cleanFx(JSON.parse(p.get('fx') || 'null')),
  };
  fs.mkdirSync(dir(job.id));
  writeJob(job);
  return job;
}
const start = (job) => {
  enqueue(job.id, () => makeShorts(job.id));
  return update(job.id, { status: 'queued', step: 'Waiting for the previous video to finish' });
};

export async function create(req, p) {
  const size = Number(req.headers['content-length']);
  if (!size) throw fail('No video file received.');
  if (size > 8e9) throw fail('Videos can be up to 8 GB.', 413);
  const job = newJob(p);
  try {
    await pipeline(req, fs.createWriteStream(path.join(dir(job.id), 'source')));
  } catch (e) {
    fs.rmSync(dir(job.id), { recursive: true, force: true });
    throw fail('Upload was interrupted.');
  }
  return start(job);
}

export function createFromLink(p, extra = {}) {
  const url = pc.checkLink(p.get('url'));
  return start(update(newJob(p).id, { url, ...extra }));
}

// An original video: p as for a link, made = what the studio needs.
export function createFromTopic(p, made, extra = {}) {
  const m = studio.cleanMade(made);
  if (!m.topic && !m.script) throw fail('Write a topic first.');
  p.set('name', m.topic || m.script.slice(0, 60));
  if (!p.get('format')) p.set('format', 'crop');
  return start(update(newJob(p).id, { made: m, ...extra }));
}

// One clip: new start, end, headline, title or subtitles, then only it is rendered again.
export function editClip({ id, clip, start: a, end: b, title, hook, text }) {
  const job = readJob(id), i = Math.trunc(num(clip, 0, 99, 0)), c = job.clips[i];
  if (!c) throw fail('Clip not found', 404);
  if (!['done', 'error'].includes(job.status)) throw fail('Wait until this video finishes.');
  const from = num(a, 0, job.duration, c.start), to = num(b, 0, job.duration, c.end);
  if (to - from < 2) throw fail('A clip must be at least 2 seconds long.');
  if (to - from > 300) throw fail('A clip can be up to 5 minutes long.');
  const moved = from !== c.start || to !== c.end, said = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 6000);
  const { words } = JSON.parse(fs.readFileSync(path.join(dir(id), 'transcript.json'), 'utf8'));
  const { text: gone, ...rest } = c, next = { ...rest, start: from, end: to, title: String(title ?? c.title).trim().slice(0, 100) || c.title, hook: String(hook ?? c.hook ?? '').trim().slice(0, 60) };
  const heard = spoken({ ...next }, words).map((w) => w.word).join(' ');
  // Subtitles written for another start or end no longer fit.
  if (said && said !== heard && (!moved || said !== spoken(c, words).map((w) => w.word).join(' '))) next.text = said;
  const clips = job.clips.map((x, k) => (k === i ? next : x));
  update(id, { clips });
  enqueue(id, async () => {
    update(id, { status: 'rendering', step: 'Rendering the clip again', progress: '' });
    const version = Date.now(), old = next.version, now = readJob(id);
    await renderClip(now, i, words, now.style, now.banner, version);
    update(id, { clips: readJob(id).clips.map((x, k) => (k === i ? { ...x, version } : x)), status: 'done', step: '' });
    tryRemove(path.join(dir(id), clipName(i, old)));
  });
  return update(id, { status: 'queued', step: 'Waiting to render', error: null });
}
export function clipText(id, i) {
  const c = readJob(id).clips[Math.trunc(num(i, 0, 99, 0))];
  if (!c) throw fail('Clip not found', 404);
  const { words } = JSON.parse(fs.readFileSync(path.join(dir(id), 'transcript.json'), 'utf8'));
  return { text: spoken(c, words).map((w) => w.word).join(' ') };
}

export function rerender({ id, style, banner: bannerId, format, hook, under: second, fx: effects }) {
  const job = readJob(id);
  if (job.status !== 'done' && job.status !== 'error') throw fail('Wait until this video finishes.');
  if (!job.clips.length) throw fail('This video has no clips to re-render.');
  const s = cleanStyle(style), split = under.cleanUnder(second), banner = bannerId ? banners.get(bannerId) : null;
  enqueue(id, () => renderAll(id, s, banner));
  return update(id, { status: 'queued', step: 'Waiting to re-render', error: null, format: layout(format || job.format), hook: hookMode(hook || job.hook), under: split, fx: fx.cleanFx(effects) });
}

// What "Generate & post" needs from one finished clip.
export function clipInfo(id, i) {
  const file = clipPath(id, i), c = readJob(id).clips[Math.trunc(num(i, 0, 99, 0))];
  const { words } = JSON.parse(fs.readFileSync(path.join(dir(id), 'transcript.json'), 'utf8'));
  return { file, title: c.title, text: spoken(c, words).map((w) => w.word).join(' '), ai: !!readJob(id).made, credit: readJob(id).credit || '', warning: readJob(id).unchecked ? studio.UNCHECKED : '' };
}

// Everything said in any video file. d: a folder for temporary files.
export async function speechText(file, d) {
  if (!(await banners.probe(file)).audio) return '';
  const audio = path.join(d, 'audio.mp3');
  try {
    await run('ffmpeg', ['-y', '-hide_banner', '-i', file, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '48k', audio]);
    return (await transcribe(audio, null, await loudness(audio), () => {})).segments.map((s) => s.text).join(' ');
  } finally { for (const f of [audio, path.join(d, 'part.mp3')]) tryRemove(f); }
}

export function remove(id) {
  const job = readJob(id);
  if (!['done', 'error'].includes(job.status)) throw fail('Wait until this video finishes.');
  fs.rmSync(path.join(dir(id), 'job.json')); // gone from the list even if a clip is still being played
  try { fs.rmSync(dir(id), { recursive: true, force: true, maxRetries: 5 }); } catch { /* leftovers are removed on the next start */ }
}

export function clipPath(id, i) {
  const n = Math.trunc(num(i, 0, 99, 0)), version = readJob(id).clips[n]?.version;
  const file = [clipName(n, version), `clip-${n}.mp4`].map((f) => path.join(dir(id), f)).find((f) => fs.existsSync(f));
  if (!file) throw fail('Clip not found', 404);
  return file;
}
