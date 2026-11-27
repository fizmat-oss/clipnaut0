// Generate & post: AI writes the title, description, tags, caption and thumbnail from what is said in the video,
// then it is posted now or at a set time. Automations do this for new Shorts clips, or pick long YouTube videos
// in a niche and make the clips themselves, on the chosen days and times.
// Each post lives in <data folder>/posts/<id>/ (post.json, video.mp4, thumb). Automations: <data folder>/posts/automations.json.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { generate } from './ai.js';
import { imageBytes } from './image.js';
import { checkId } from './voices.js';
import { cleanFx } from './effects.js';
import * as banners from './banners.js';
import * as under from './under.js';
import { getSettings, youtubeKey } from './settings.js';
import { cached } from './cache.js';
import { outliers, resolveChannelId } from './youtube.js';
import { uploadVideo, setThumbnailBytes } from './youtubeAuth.js';
import * as shorts from './shorts.js';
import * as studio from './studio.js';
import * as radar from './radar.js';
import * as guard from './guard.js';
import * as results from './results.js';
import * as tiktok from './tiktok.js';
import { DATA } from './paths.js';

const ROOT = process.env.GROWTHLAB_POSTS || path.join(DATA, 'posts'); // the variable is for tests
fs.mkdirSync(ROOT, { recursive: true });
const AUTOS = path.join(ROOT, 'automations.json');
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const dir = (id) => path.join(ROOT, checkId(id));
const save = (file, x) => { fs.writeFileSync(`${file}.tmp`, JSON.stringify(x, null, 2)); fs.renameSync(`${file}.tmp`, file); }; // never half-written
const read = (id) => { try { return JSON.parse(fs.readFileSync(path.join(dir(id), 'post.json'), 'utf8')); } catch (e) { throw e.code === 'ENOENT' ? fail('That post no longer exists.', 404) : e; } };
const update = (id, patch) => { const p = { ...read(id), ...patch }; save(path.join(dir(id), 'post.json'), p); return p; };
export const videoPath = (id) => { const f = path.join(dir(id), 'video.mp4'); if (read(id).videoGone) throw fail('This video was cleaned up after posting.', 404); return f; };
export const thumb = (id) => { const f = path.join(dir(id), 'thumb'); if (!fs.existsSync(f)) throw fail('No thumbnail yet.', 404); return { file: f, type: read(id).thumbType }; };
export const posts = () => fs.readdirSync(ROOT).flatMap((id) => { try { return [read(id)]; } catch { return []; } }).sort((a, b) => b.createdAt - a.createdAt);
export const automations = () => { try { return JSON.parse(fs.readFileSync(AUTOS, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return []; throw e; } };
export const list = () => {
  const jobs = shorts.list();
  const step = (a) => { const j = jobs.find((x) => x.id === a.run?.job); return j ? `${j.step} ${j.progress || ''}`.trim() : ''; };
  return { posts: posts(), automations: automations().map((a) => ({ ...a, step: step(a) })) };
};

// ---------- writing ----------
const oneLine = (v, max) => String(v || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max).trim();
// Models ignore length rules, so YouTube's and TikTok's limits are applied here.
export function tidyWriting(w) {
  const tags = [];
  for (const t of (w.tags || []).map((x) => oneLine(x, 60).replace(/[#,"]/g, '')).filter(Boolean)) if ([...tags, t].join(',').length <= 450 && !tags.includes(t)) tags.push(t);
  return {
    title: oneLine(w.title, 100), description: String(w.description || '').replace(/[<>]/g, '').trim().slice(0, 4900), tags: tags.join(', '),
    caption: oneLine(w.caption, 2000), thumbPrompt: oneLine(w.thumbnailPrompt, 700),
  };
}

let queue = Promise.resolve(); // one at a time: speech-to-text and image limits
function write(id, after = () => {}) {
  update(id, { status: 'writing', step: 'Waiting', error: null });
  queue = queue.then(async () => {
    try {
      let p = update(id, { step: 'Reading what is said in the video' });
      if (p.text == null) p = update(id, { text: await shorts.speechText(videoPath(id), dir(id)) });
      update(id, { step: 'AI is writing the title, description and tags' });
      const w = tidyWriting(await generate('post', { spokenInVideo: p.text.slice(0, 6000) || '(no speech)', videoName: p.name, vertical: p.vertical }, { strong: true }));
      if (p.credit) w.description = `${w.description}

${p.credit}`;
      if (p.ai && !/#aigenerated/i.test(w.caption)) w.caption = `${w.caption} #AIgenerated`.trim(); // TikTok asks for a label
      if (!w.title) throw fail('The AI returned no title. Try again.', 502);
      update(id, { ...w, step: 'Making the thumbnail' });
      const note = await makeThumb(id, w.thumbPrompt || w.title).then(() => null, (e) => `No thumbnail: ${e.message}`);
      const tt = Object.fromEntries(Object.entries(p.tt).map(([acc, o]) => [acc, { ...o, caption: o.caption || w.caption }]));
      update(id, { step: 'Checking the video' });
      const others = posts().filter((x) => x.id !== id && x.twin !== id && ['review', 'scheduled', 'handoff', 'posting', 'posted'].includes(x.status));
      const problems = await guard.check(videoPath(id), { ...read(id), ...w }, others, getSettings().blockedWords).catch(() => []); // a failed check must not lose the post
      if (p.warning) problems.push(p.warning);
      after(update(id, { status: 'review', step: '', note, tt, problems }));
    } catch (e) { if (fs.existsSync(dir(id))) update(id, { status: 'error', step: '', error: e.message }); }
  });
}

async function makeThumb(id, prompt) {
  const p = read(id), img = await imageBytes(prompt, crypto.randomInt(1e9), ...(p.vertical ? [768, 1344] : [1280, 720]));
  fs.writeFileSync(path.join(dir(id), 'thumb'), img.bytes);
  return update(id, { thumbPrompt: prompt, thumbType: img.type, thumbAt: Date.now() });
}
export function newThumb({ id, prompt }) {
  if (['posting', 'posted', 'writing'].includes(read(id).status)) throw fail('This post cannot be changed now.');
  return makeThumb(id, oneLine(prompt, 700));
}

const base = (name) => ({ id: crypto.randomUUID(), createdAt: Date.now(), name: oneLine(name, 120) || 'Video', status: 'writing', step: 'Waiting', at: null, yt: [], tt: {}, ext: [], privacy: 'private', kids: false, results: {}, errors: {} });

async function begin(p, put, after) {
  fs.mkdirSync(dir(p.id));
  try {
    await put(path.join(dir(p.id), 'video.mp4'));
    const m = await banners.probe(path.join(dir(p.id), 'video.mp4'));
    save(path.join(dir(p.id), 'post.json'), { ...p, vertical: m.height > m.width, seconds: m.duration });
  } catch (e) {
    fs.rmSync(dir(p.id), { recursive: true, force: true });
    throw e.status ? e : fail('That file could not be read as a video.');
  }
  write(p.id, after);
  return read(p.id);
}

// The clip is copied, so re-doing or deleting the Shorts job later never changes what gets posted.
export function fromClip({ job, clip }, extra = {}, after) {
  const c = shorts.clipInfo(job, clip);
  return begin({ ...base(c.title), clip: `${job}:${clip}`, text: c.text, ...(c.ai && { ai: true }), ...(c.credit && { credit: c.credit }), ...(c.warning && { warning: c.warning }), ...extra }, (f) => fs.promises.copyFile(c.file, f), after);
}
export function fromUpload(req, name) {
  const size = Number(req.headers['content-length']);
  if (!size) throw fail('No video file received.');
  if (size > 4e9) throw fail('Videos can be up to 4 GB.', 413);
  return begin(base(name), (f) => pipeline(req, fs.createWriteStream(f)));
}
export function rewrite({ id }) {
  const p = read(id), a = automations().find((x) => x.id === p.autoId);
  if (!['review', 'error'].includes(p.status)) throw fail('This post cannot be rewritten now.');
  write(id, a ? (q) => plan(a, q) : undefined); // an automation's post goes back to its schedule
  return read(id);
}

// ---------- saving and scheduling ----------
const PRIVACY = ['private', 'unlisted', 'public'];
const bools = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k] === true]));
const ttOptions = (tt) => Object.fromEntries(Object.entries(tt || {}).slice(0, 10).map(([id, o]) => [tiktok.checkId(id),
  { privacy: String(o.privacy || ''), caption: String(o.caption || '').slice(0, 2200), ...bools(o, ['comment', 'duet', 'stitch', 'consent']) }]));
const words = (v, n) => [...new Set(String(v || '').split(/[,\n]/).map((x) => oneLine(x, 100)).filter(Boolean))].slice(0, n);
// ext: TikTok accounts (just names) posted to with the browser extension; extAuto: the extension also presses Post.
const targets = (b) => ({ ext: words(b.ext, 10), extAuto: b.extAuto === true, yt: [...new Set((b.yt || []).map(String))].slice(0, 20), tt: ttOptions(b.tt), privacy: PRIVACY.includes(b.privacy) ? b.privacy : 'private', kids: b.kids === true });
const ttParams = (account, o) => new URLSearchParams({ ...o, account });

export function checkReady(p) {
  if (!p.yt.length && !Object.keys(p.tt).length && !(p.extAuto && p.ext?.length)) throw fail('Choose at least one account.');
  const known = getSettings().youtubeAccounts.map((a) => a.id);
  if (p.yt.some((id) => !known.includes(id))) throw fail('A chosen YouTube channel is no longer connected.');
  if (p.yt.length && !p.title) throw fail('Add a title.');
  for (const [id, o] of Object.entries(p.tt)) tiktok.postBody(ttParams(id, o), ''); // refuses a missing audience or agreement
}

// action: 'draft' keeps it for later, 'schedule' posts at `at`, 'now' posts straight away.
export function edit(b) {
  const old = read(b.id);
  if (!['review', 'scheduled', 'error'].includes(old.status)) throw fail('This post cannot be changed now.');
  const p = { ...old, ...targets(b), title: oneLine(b.title, 100), description: String(b.description || '').replace(/[<>]/g, '').slice(0, 5000), tags: oneLine(b.tags, 480), useThumb: b.useThumb !== false, error: null };
  const at = b.action === 'now' ? Date.now() : +b.at || null;
  if (b.action === 'draft') return update(b.id, { ...p, at, status: 'review' });
  checkReady(p);
  if (b.action === 'schedule' && !(at > Date.now())) throw fail('Choose a time in the future.');
  if (!['schedule', 'now'].includes(b.action)) throw fail('Unknown action.');
  // Accounts that already got it stay done, so a retry never posts twice.
  const out = update(b.id, { ...p, at, status: 'scheduled', errors: {}, claims: {}, handoffAt: null });
  if (b.action === 'now') tick();
  return out;
}

// Drag and drop in the calendar.
export function move({ id, at }) {
  const p = read(id);
  if (!['review', 'scheduled'].includes(p.status)) throw fail('Only posts that are waiting or scheduled can be moved.');
  if (!(+at > Date.now() + 60000)) throw fail('Choose a time in the future.');
  return update(id, { at: +at });
}
// The free times automations will fill, for the calendar.
export const openSlots = (days) => automations().filter((a) => a.on && a.source !== 'clips').flatMap((a) => { const t = taken(a); return slots(a, Date.now(), days).filter((x) => !t.includes(x)).map((at) => ({ at, name: a.name, id: a.id })); });
// A posted video's file (its history stays). Returns the bytes freed.
export function dropVideo(id) {
  const f = path.join(dir(id), 'video.mp4');
  if (read(id).status !== 'posted' || !fs.existsSync(f)) return 0;
  const { size } = fs.statSync(f);
  try { fs.rmSync(f); } catch { return 0; } // being played
  update(id, { videoGone: true });
  return size;
}

export function remove(id) {
  if (['posting', 'writing'].includes(read(id).status)) throw fail('Wait until this post finishes.');
  fs.rmSync(path.join(dir(id), 'post.json')); // gone from the list (and never posted) even if the video is being played
  try { fs.rmSync(dir(id), { recursive: true, force: true, maxRetries: 5 }); } catch { /* a player holds the video; harmless leftover */ }
}

// ---------- posting ----------
const asRequest = (file) => Object.assign(fs.createReadStream(file), { headers: { 'content-length': String(fs.statSync(file).size), 'content-type': 'video/mp4' } });
async function withVideo(id, fn) {
  const req = asRequest(videoPath(id));
  try { return await fn(req); } finally { req.destroy(); }
}

// What a post is once some accounts are dealt with: done, failed, or waiting for TikToks in the browser.
function settle(p) {
  const n = Object.keys(p.errors).length, left = (p.ext || []).filter((x) => !p.results[`ext:${x}`]);
  if (n) return { status: 'error', step: '', error: `${n} account${n > 1 ? 's' : ''} failed. Fix it and post again; accounts that worked are skipped.` };
  if (!left.length) return { status: 'posted', step: '', postedAt: Date.now(), error: null };
  return p.extAuto ? { status: 'handoff', step: '' } : { status: 'review', step: '' };
}
// "I posted it" for a TikTok posted with the browser extension.
export function postedByHand({ id, account }) {
  const p = read(id), key = `ext:${account}`;
  if (!p.ext?.includes(account)) throw fail('That account is not on this post.');
  if (!['review', 'scheduled', 'error', 'handoff'].includes(p.status)) throw fail('This post cannot be changed now.');
  const { [key]: gone, ...errors } = p.errors, next = { ...p, errors, results: { ...p.results, [key]: { status: 'posted by you', at: Date.now() } } };
  const left = p.status === 'scheduled' || [...p.yt, ...Object.keys(p.tt)].some((k) => !next.results[k]);
  return update(id, { results: next.results, errors, ...(!left && settle(next)) });
}

// ---------- TikToks the extension posts by itself ----------
const LATE = 6 * 3600000, CLAIM = 20 * 60000;
// The next one due for this account. Claimed first and never handed out again, so it can't be posted twice.
export const EXT_VERSION = JSON.parse(fs.readFileSync(new URL('../extension/manifest.json', import.meta.url), 'utf8')).version;
const older = (v) => { const a = String(v || '1.1').split('.').map(Number), b = [1, 2]; return a[0] < b[0] || (a[0] === b[0] && (a[1] || 0) < b[1]); }; // before 1.2 TikTok could keep the file's name as the caption
export const seen = () => Object.values(G.seen).map((s) => ({ ...s, old: older(s.version) }));
export function extNext({ account, version }) {
  G.seen[String(account || '').slice(0, 60).toLowerCase()] = { account: String(account || '').slice(0, 60), version: String(version || '1.1').slice(0, 10), at: Date.now() };
  if (older(version)) return { id: null };
  const now = Date.now(), plain = (n) => String(n || '').replace(/^@/, '').toLowerCase();
  const free = (x) => x.ext.find((n) => plain(n) === plain(account) && !x.results[`ext:${n}`] && !x.claims?.[n]);
  const p = posts().filter((x) => x.extAuto && x.handoffAt && now - x.handoffAt < LATE && ['handoff', 'error'].includes(x.status))
    .sort((a, b) => a.handoffAt - b.handoffAt)
    .find(free);
  if (!p) return { id: null, version: EXT_VERSION };
  const name = free(p);
  update(p.id, { claims: { ...p.claims, [name]: now } });
  return { id: p.id, account: name, version: EXT_VERSION };
}
export function extResult({ id, account, error }) {
  const p = read(id), key = `ext:${account}`;
  if (!p.claims?.[account] || p.results[key]) throw fail('Nothing was waiting for that account.');
  const next = error ? { ...p, errors: { ...p.errors, [key]: oneLine(error, 300) } } : { ...p, errors: Object.fromEntries(Object.entries(p.errors).filter(([k]) => k !== key)), results: { ...p.results, [key]: { status: 'posted', at: Date.now() } } };
  return update(id, { errors: next.errors, results: next.results, ...(['handoff', 'error'].includes(p.status) && settle(next)) });
}
// Chrome closed, or it went quiet half-way.
function checkHandoffs(now) {
  for (const p of posts().filter((x) => x.status === 'handoff')) {
    const errors = { ...p.errors };
    for (const n of p.ext.filter((x) => !p.results[`ext:${x}`])) {
      if (p.claims?.[n]) { if (now - p.claims[n] > CLAIM) errors[`ext:${n}`] = 'Chrome stopped answering. Look at TikTok first: it may already be there. If it is, press "I posted it".'; }
      else if (now - p.handoffAt > LATE) errors[`ext:${n}`] = 'Not posted: Chrome with this account was closed, or the extension is off.';
    }
    if (Object.keys(errors).length > Object.keys(p.errors).length) update(p.id, { errors, ...settle({ ...p, errors }) });
  }
}

async function publish(id) {
  let p = update(id, { status: 'posting', step: 'Posting', errors: {} });
  const done = (key, r) => { p = update(id, { results: { ...p.results, [key]: { ...r, at: Date.now() } } }); };
  const bad = (key, e) => { p = update(id, { errors: { ...p.errors, [key]: e.message } }); };
  const img = p.useThumb !== false && fs.existsSync(path.join(dir(id), 'thumb')) ? { bytes: fs.readFileSync(path.join(dir(id), 'thumb')), type: p.thumbType } : null;
  for (const ch of p.yt) {
    if (p.results[ch]) continue;
    try {
      const searchParams = new URLSearchParams({ channel: ch, title: p.title, description: p.description, tags: p.tags, privacy: p.privacy, kids: String(p.kids), ai: String(!!p.ai) });
      const v = await withVideo(id, (req) => uploadVideo(req, { searchParams }));
      done(ch, { url: v.url, status: v.privacy });
      if (img) await setThumbnailBytes(v.id, img, ch).catch((e) => done(ch, { url: v.url, status: v.privacy, note: e.message }));
    } catch (e) { bad(ch, e); }
  }
  for (const [acc, o] of Object.entries(p.tt)) {
    if (p.results[acc]) continue;
    try { done(acc, await withVideo(id, (req) => tiktok.post(req, ttParams(acc, o), { key: `${id}-${acc}`, cover: img }))); } catch (e) { bad(acc, e); }
  }
  update(id, { ...settle(p), handoffAt: Date.now() });
}

// ---------- automations ----------
// Times of day ("HH:MM", this PC's clock) on the chosen days, from now on.
export function slots({ times, every, weekdays = [], monthdays = [] }, now, days) {
  const out = [];
  for (let day = 0; day < days; day++) {
    const d = new Date(now);
    d.setDate(d.getDate() + day);
    if (every === 'week' && !weekdays.includes(d.getDay())) continue;
    if (every === 'month' && !monthdays.includes(d.getDate())) continue;
    for (const t of [...times].sort()) {
      const [h, m] = t.split(':').map(Number);
      if (d.setHours(h, m, 0, 0) > now + 5 * 60000) out.push(+d);
    }
  }
  return out;
}
export function nextSlot(a, taken, now = Date.now()) {
  const at = slots(a, now, 400).find((t) => !taken.includes(t));
  if (!at) throw fail('No free time was found.');
  return at;
}
const taken = (a, except) => posts().filter((p) => p.autoId === a.id && p.at && p.id !== except).map((p) => p.at);

const SOURCES = ['clips', 'outlier', 'popular', 'author', 'channels', 'ai']; // 'ai' = original videos about the niche; 'clips' = videos made by hand on the Shorts page
const whole = (v, min, max, d) => Math.min(max, Math.max(min, Math.round(+v) || d));
const daysOf = (v, min, max) => [...new Set((v || []).map(Number))].filter((n) => Number.isInteger(n) && n >= min && n <= max).sort((x, y) => x - y);

export function saveAutomation(b) {
  const all = automations(), old = all.find((a) => a.id === b.id), t = targets(b);
  const times = [...new Set((b.times || []).filter((x) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x)))].slice(0, 12).sort();
  if (!times.length) throw fail('Add at least one time of day.');
  if (!t.yt.length && !Object.keys(t.tt).length && !t.ext.length) throw fail('Choose at least one account.');
  for (const o of Object.values(t.tt)) { if (!o.privacy) throw fail('Choose who can see the TikTok.'); o.consent = false; o.caption = ''; } // agreed per video, after seeing it
  const every = ['week', 'month'].includes(b.every) ? b.every : 'day', weekdays = daysOf(b.weekdays, 0, 6), monthdays = daysOf(b.monthdays, 1, 31);
  if ((every === 'week' && !weekdays.length) || (every === 'month' && !monthdays.length)) throw fail('Choose at least one day.');
  const source = SOURCES.includes(b.source) ? b.source : 'clips', niche = words(b.niche, 5), channels = words(b.channels, 5);
  if (['outlier', 'popular', 'author', 'ai'].includes(source) && !niche.length) throw fail('Add a niche.');
  if (source === 'channels' && !channels.length) throw fail('Add at least one channel.');
  const m = b.make || {}, minLen = whole(m.minLen, 5, 120, 20);
  if (m.banner) banners.get(m.banner); // refuses a deleted one
  const on = b.on !== false;
  const a = {
    id: old?.id || crypto.randomUUID(), name: oneLine(b.name, 60) || 'Automation', on, times, every, weekdays, monthdays, ...t,
    source, niche, channels, days: [7, 30, 90, 365].includes(+b.days) ? +b.days : 30, length: b.length === 'long' ? 'long' : 'medium', maxMinutes: whole(b.maxMinutes, 5, 180, 30), free: b.free !== false,
    make: {
      minLen, maxLen: whole(m.maxLen, minLen + 5, 180, 60), format: String(m.format || 'blur').slice(0, 20), hook: String(m.hook || 'all').slice(0, 10),
      language: /^[a-z]{2}$/.test(m.language || '') ? m.language : '', banner: m.banner ? checkId(m.banner) : '', under: under.cleanUnder(m.under), style: shorts.cleanStyle(m.style), fx: cleanFx(m.fx),
    },
    made: studio.cleanMade({ ...b.made, topic: '', script: '' }), ideas: String(Array.isArray(b.ideas) ? b.ideas.join('\n') : b.ideas || '').split('\n').map((x) => oneLine(x, 200)).filter((x) => x && !old?.doneIdeas?.includes(x)).slice(0, 100), doneIdeas: old?.doneIdeas || [],
    minScore: Math.min(100, Math.max(0, Math.round(+b.minScore) || 0)), max: whole(b.max, 1, 10, 3),
    auto: b.auto === true, handled: old?.handled || [], used: old?.used || [], run: old?.run || null, error: null, retryAt: 0,
    since: old?.on && on ? old.since : Date.now(), // only videos made after it was switched on
  };
  save(AUTOS, old ? all.map((x) => (x.id === a.id ? a : x)) : [...all, a]);
  return a;
}
export const removeAutomation = (id) => save(AUTOS, automations().filter((a) => a.id !== id));
const patchAuto = (id, patch) => save(AUTOS, automations().map((a) => (a.id === id ? { ...a, ...patch } : a)));
// An idea from the trend radar: next in line for an automation that makes AI videos.
export function addIdea({ id, idea }) {
  const a = automations().find((x) => x.id === id), topic = oneLine(idea, 200);
  if (!a || a.source !== 'ai') throw fail('Choose an automation that makes AI videos.');
  if (!topic) throw fail('Write an idea first.');
  if (![...(a.ideas || []), ...(a.doneIdeas || [])].some((x) => x.toLowerCase() === topic.toLowerCase())) patchAuto(id, { ideas: [topic, ...(a.ideas || [])].slice(0, 100) });
  return { ok: true };
}

export const pickClips = (a, job) => job.clips.map((c, i) => ({ ...c, i })).filter((c) => c.version && c.score >= a.minScore).sort((x, y) => y.score - x.score).slice(0, a.max);

// The alphabet a title is mostly written in.
const SCRIPTS = { Latin: /\p{Script=Latin}/gu, Cyrillic: /\p{Script=Cyrillic}/gu, Armenian: /\p{Script=Armenian}/gu, Devanagari: /\p{Script=Devanagari}/gu, Arabic: /\p{Script=Arabic}/gu, Han: /\p{Script=Han}/gu, Kana: /[\p{Script=Hiragana}\p{Script=Katakana}]/gu, Hangul: /\p{Script=Hangul}/gu, Bengali: /\p{Script=Bengali}/gu, Tamil: /\p{Script=Tamil}/gu, Telugu: /\p{Script=Telugu}/gu, Thai: /\p{Script=Thai}/gu };
const ALPHABET = { en: 'Latin', es: 'Latin', de: 'Latin', fr: 'Latin', pt: 'Latin', it: 'Latin', tr: 'Latin', id: 'Latin', ru: 'Cyrillic', uk: 'Cyrillic', hy: 'Armenian', hi: 'Devanagari', ar: 'Arabic', ur: 'Arabic', zh: 'Han', ja: 'Kana', ko: 'Hangul', bn: 'Bengali', ta: 'Tamil', te: 'Telugu' };
export function titleFits(title, lang) {
  const want = ALPHABET[lang];
  if (!want) return true;
  const count = Object.fromEntries(Object.entries(SCRIPTS).map(([k, r]) => [k, (title.match(r) || []).length]));
  const total = Object.values(count).reduce((s, n) => s + n, 0);
  if (lang === 'ja') count.Kana += count.Han; // Japanese mixes both
  // Spanish, Portuguese and similar give themselves away with their own letters when English is wanted.
  if (lang === 'en' && /[ñ¿¡ãõçáéíóúâêôàèìòù]/i.test(title)) return false;
  return total === 0 || count[want] / total >= 0.8;
}

// Long videos this automation may use, best first.
export function rankVideos(list, a) {
  const by = { popular: 'views', author: 'subscribers' }[a.source] || 'breakout', lang = a.make.language;
  return list.filter((v) => v.seconds >= 240 && v.seconds <= a.maxMinutes * 60 && !a.used.includes(v.id) && (!lang || ((!v.language || v.language.startsWith(lang)) && titleFits(v.title || '', lang))))
    .sort((x, y) => y[by] - x[by] || y.views - x.views);
}

async function findVideo(a) {
  const key = youtubeKey(), list = a.source === 'channels' ? a.channels : a.niche;
  const extra = { videoDuration: a.length, maxResults: 50, ...(a.free && { videoLicense: 'creativeCommon' }), ...(a.make.language && { relevanceLanguage: a.make.language }) };
  // Starts from the next niche or channel each time, so all of them get a turn. One search = 100 quota units, kept for a day.
  for (let n = 0; n < list.length; n++) {
    const term = list[(a.used.length + n) % list.length];
    const found = await cached(`av:${a.source === 'channels'}:${a.days}:${JSON.stringify(extra)}:${term}`, async () => (a.source === 'channels'
      ? outliers('', a.days, key, { ...extra, channelId: await resolveChannelId(term, key) }) : outliers(term, a.days, key, extra)));
    const v = rankVideos(found, a)[0];
    if (v) return v;
  }
  throw fail(`No new video was found. Try ${a.free ? 'allowing videos that are not free to reuse, ' : ''}a longer period, a longer video, or other words.`);
}

async function startVideo(a, count) {
  const v = await findVideo(a), { under: second, style, fx, ...m } = a.make;
  const p = new URLSearchParams({ ...m, fx: JSON.stringify(fx || null), count, under: JSON.stringify(second), style: JSON.stringify(style), name: v.title, url: `https://www.youtube.com/watch?v=${v.id}` });
  const job = shorts.createFromLink(p, { autoId: a.id, automation: a.name, strictLanguage: !!a.make.language });
  patchAuto(a.id, { run: { job: job.id, video: v.id, title: v.title, channel: v.channel }, error: null });
}

// What happens once a clip is written: it gets its time, and what may go out without asking is scheduled.
export function plan(a, p) {
  const at = p.at > Date.now() ? p.at : nextSlot(a, taken(a, p.id)), now = automations().find((x) => x.id === a.id);
  // It may have been switched off, or told to ask first, while this was being made.
  const go = { yt: now?.auto ? p.yt : [], ext: now?.extAuto ? p.ext || [] : [] };
  if (!now?.on || p.problems?.length || !(go.yt.length + go.ext.length)) return update(p.id, { at }); // anything the guard found needs a person
  // The rest waits for a click, as its own post. Zernio's TikToks always do: its API makes you confirm you saw each video.
  const rest = { yt: p.yt.filter((x) => !go.yt.includes(x)), tt: p.tt, ext: (p.ext || []).filter((x) => !go.ext.includes(x)) };
  if (rest.yt.length || Object.keys(rest.tt).length || rest.ext.length) {
    const id = crypto.randomUUID();
    fs.cpSync(dir(p.id), dir(id), { recursive: true });
    save(path.join(dir(id), 'post.json'), { ...read(p.id), id, twin: p.id, at, ...rest, extAuto: false });
  }
  return update(p.id, { at, ...go, tt: {}, extAuto: go.ext.length > 0, status: 'scheduled' });
}

// An original video about the next idea; the AI thinks of new ones when the list is empty.
async function startAi(a) {
  const winners = results.winners(posts(), a.id);
  let list = a.ideas || [];
  if (!list.length) {
    const niche = a.niche[(a.doneIdeas || []).length % a.niche.length], done = new Set((a.doneIdeas || []).map((x) => x.toLowerCase()));
    // What people read about today comes first: a timely video is found more. Without trends, the AI's own ideas.
    list = await radar.ideas(niche).then((r) => r.ideas.map((x) => x.topic).filter((x) => !done.has(x.toLowerCase())), () => []);
    if (!list.length) list = await studio.ideas(niche, a.doneIdeas || [], winners);
    if (!list.length) throw fail('The AI found no new ideas. Add some to the automation, or change the niche.');
  }
  const [topic, ...rest] = list, { under: second, style, fx, ...m } = a.make;
  const p = new URLSearchParams({ ...m, fx: JSON.stringify(fx || null), under: JSON.stringify(second), style: JSON.stringify(style) });
  const job = shorts.createFromTopic(p, { ...a.made, topic }, { autoId: a.id, automation: a.name, winners });
  patchAuto(a.id, { run: { job: job.id, ai: true, title: topic, channel: 'AI video' }, ideas: rest, doneIdeas: [...(a.doneIdeas || []), topic].slice(-300), error: null });
}

// Turns one clip into a post, planned for this automation's next free time.
const post = (a, job, clip, credit) => fromClip({ job, clip }, { automation: a.name, autoId: a.id, ...(credit && { credit }), at: nextSlot(a, taken(a)), yt: a.yt, tt: a.tt, ext: a.ext || [], privacy: a.privacy, kids: a.kids }, (p) => plan(a, p));

const HOUR = 3600000, WAITING = 10;
async function advance(a, jobs, force) {
  // 1. A video it picked: wait for its clips, then plan them.
  if (a.run) {
    const job = jobs.find((j) => j.id === a.run.job);
    if (job && !['done', 'error'].includes(job.status)) return;
    const stopped = !job || /^Interrupted/.test(job.error || ''); // not the video's fault: it may be picked again
    const clips = job?.status !== 'done' ? [] : a.run.ai ? pickClips({ minScore: 0, max: 1 }, job) : pickClips(a, job);
    const error = clips.length ? null : !job ? 'The video was deleted before it was finished.' : `"${a.run.title}": ${job.error || 'no clip reached your lowest score.'}`;
    // Marked first: a crash can skip a video but never post it twice.
    const fails = error && !stopped ? (a.fails || 0) + 1 : 0; // one bad video: try the next soon; many in a row: something else is wrong
    patchAuto(a.id, { run: null, fails, error, retryAt: error ? Date.now() + (fails < 4 ? 60000 : HOUR) : 0, ...(a.run.ai ? stopped && { ideas: [a.run.title, ...(a.ideas || [])], doneIdeas: (a.doneIdeas || []).filter((x) => x !== a.run.title) } : !stopped && { used: [...a.used, a.run.video].slice(-500) }) });
    for (const c of clips) await post(a, job.id, c.i, a.run.ai ? null : oneLine(`Original video: ${a.run.title} by ${a.run.channel}`, 250) + ` https://youtu.be/${a.run.video}`);
    return;
  }
  // 2. Videos made by hand on the Shorts page.
  if (a.source === 'clips') {
    for (const job of jobs.filter((j) => a.on && j.status === 'done' && !j.autoId && j.createdAt > a.since && !a.handled.includes(j.id))) {
      a.handled = [...a.handled, job.id].slice(-200);
      patchAuto(a.id, { handled: a.handled });
      for (const c of pickClips(a, job)) await post(a, job.id, c.i);
    }
    return;
  }
  // 3. Free times in the next 24 hours: pick a new video.
  const mine = posts().filter((p) => p.autoId === a.id), used = mine.map((p) => p.at), now = Date.now();
  const free = slots(a, now, 2).filter((t) => t <= now + 24 * HOUR && !used.includes(t)).length;
  if (!force) {
    if (!a.on || !free || now < a.retryAt || mine.some((p) => p.status === 'writing')) return;
    if (mine.filter((p) => ['review', 'error'].includes(p.status)).length >= WAITING) throw fail(`Paused: ${WAITING} clips are waiting for you. Post or delete some.`);
  }
  if (a.source === 'ai') await startAi(automations().find((x) => x.id === a.id) || a); // the idea list may just have been edited
  else await startVideo(a, Math.min(a.max, free || a.times.length));
}

async function runOne(a, jobs, force) {
  if (G.making.has(a.id)) return;
  G.making.add(a.id);
  try { await advance(a, jobs, force); } catch (e) {
    patchAuto(a.id, { error: e.message, retryAt: Date.now() + HOUR });
    if (force) throw e;
  } finally { G.making.delete(a.id); }
}
export async function runNow(id) {
  const a = automations().find((x) => x.id === id);
  if (!a || a.source === 'clips') throw fail('This automation cannot be started by hand.');
  if (a.run || G.making.has(id)) throw fail('It is already making a video.');
  await runOne(a, shorts.list(), true);
  return list();
}

const KEEP = 3 * 24 * HOUR; // downloaded videos are big; the clips were copied into the posts
function runAutomations() {
  const autos = automations();
  if (!autos.length) return;
  const jobs = shorts.list();
  for (const a of autos) runOne(a, jobs);
  for (const j of jobs) if (j.autoId && ['done', 'error'].includes(j.status) && Date.now() - j.createdAt > KEEP && !autos.some((a) => a.run?.job === j.id)) shorts.remove(j.id);
}

// ---------- clock ----------
// globalThis: one clock per process even if this file is ever loaded twice (older versions ran inside Vite, which did), since two clocks would post twice.
const G = (globalThis.growthlabAutopost ??= { active: new Set() });
G.making ??= new Set();
G.seen ??= {}; // when each TikTok account's Chrome last asked for work
export function tick(now = Date.now()) {
  for (const p of posts().filter((x) => x.status === 'scheduled' && x.at <= now && !G.active.has(x.id))) {
    if (now - p.at > LATE) { update(p.id, { status: 'error', error: 'Missed: Clipnaut was closed at that time. Choose a new time.' }); continue; }
    G.active.add(p.id);
    publish(p.id).catch((e) => { try { update(p.id, { status: 'error', step: '', error: e.message }); } catch { /* deleted */ } }).finally(() => G.active.delete(p.id));
  }
  checkHandoffs(now);
  if (process.env.NODE_TEST_CONTEXT) return;
  runAutomations();
  results.maybe(posts(), now);
}
if (!process.env.NODE_TEST_CONTEXT) {
  for (const p of posts()) {
    if (p.status === 'writing') update(p.id, { status: 'error', step: '', error: 'Interrupted: the app was restarted. Press Write again.' });
    if (p.status === 'posting' && !G.active.has(p.id)) update(p.id, { status: 'error', step: '', error: 'Interrupted while posting. Check the account first: it may already be there.' });
  }
  clearInterval(G.timer);
  G.timer = setInterval(() => { try { tick(); } catch (e) { console.error('Autopost:', e.message); } }, 20000);
}
