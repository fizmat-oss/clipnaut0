import { scoreTitle } from './titleScore.js';
import { outliers, channelReport } from './youtube.js';
import { publicSettings, saveSettings, pickEditable, youtubeKey, getSettings } from './settings.js';
import { coachStream, generate, generatorKinds, aiError } from './ai.js';
import { listModels } from './openaiCompat.js';
import { imageBytes } from './image.js';
import { authUrl, handleCallback, disconnect, useAccount, uploadVideo, setThumbnail, redirectUri } from './youtubeAuth.js';
import * as voices from './voices.js';
import * as shorts from './shorts.js';
import * as banners from './banners.js';
import * as tiktok from './tiktok.js';
import * as under from './under.js';
import * as youtubeAnalytics from './youtubeAnalytics.js';
import * as research from './research.js';
import * as optimize from './optimize.js';
import * as studio from './studio.js';
import * as music from './music.js';
import * as presets from './presets.js';
import * as results from './results.js';
import * as control from './control.js';
import * as remote from './remote.js';
import * as autopost from './autopost.js';
import * as radar from './radar.js';
import { cached } from './cache.js';
import fs from 'node:fs';
import { pipeline } from 'node:stream';

const send = (res, status, body) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
};

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 1e6) throw Object.assign(new Error('Request too large'), { status: 413 });
  }
  try { return raw ? JSON.parse(raw) : {}; } catch { throw Object.assign(new Error('Invalid JSON'), { status: 400 }); }
}

async function readRaw(req, max) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > max) throw Object.assign(new Error('File too large'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const sendWav = (res, buf) => { res.setHeader('Content-Type', 'audio/wav'); res.end(buf); };

const text = (v, max = 2000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const need = (v, msg) => { if (!v) throw Object.assign(new Error(msg), { status: 400 }); return v; };

const period = (url) => ([7, 30, 90, 365].includes(+url.searchParams.get('days')) ? +url.searchParams.get('days') : 90);

const range = (url) => ([7, 28, 90].includes(+url.searchParams.get('days')) ? +url.searchParams.get('days') : 28);

const routes = {
  'GET /api/settings': (req) => ({ ...publicSettings(), redirectUri: redirectUri(req) }),
  'GET /api/ai/models': () => listModels(),
  'POST /api/settings': async (req) => { saveSettings(pickEditable(await readJson(req))); control.applyAwake(); return publicSettings(); },

  'GET /api/keywords': async (req, url) => {
    const q = need(text(url.searchParams.get('q'), 100).toLowerCase(), 'q is required');
    return research.keyword(q);
  },

  'GET /api/outliers': async (req, url) => {
    const q = need(text(url.searchParams.get('q'), 100), 'q is required');
    const days = [7, 30, 90, 365].includes(+url.searchParams.get('days')) ? +url.searchParams.get('days') : 30;
    const key = youtubeKey();
    return cached(`out:${q}:${days}`, async () => ({ term: q, days, videos: (await outliers(q, days, key)).map(({ tags, ...v }) => v) }));
  },

  'GET /api/channel': async (req, url) => {
    const s = getSettings();
    const q = url.searchParams.get('mine') ? need(s.youtubeChannel?.id || s.myChannel, 'Enter your channel (@handle or link) under "Your channel" in Settings.')
      : need(text(url.searchParams.get('q'), 200), 'Enter a channel name, @handle, or link');
    const key = youtubeKey();
    return cached(`ch:${q}`, () => channelReport(q, key));
  },

  'POST /api/title-score': async (req) => {
    const titles = (await readJson(req)).titles;
    if (!Array.isArray(titles) || !titles.length) throw Object.assign(new Error('Send at least one title'), { status: 400 });
    return titles.slice(0, 20).map((t) => scoreTitle(text(t, 200)));
  },

  'POST /api/generate': async (req) => {
    const { kind, input } = await readJson(req);
    if (!generatorKinds.includes(kind)) throw Object.assign(new Error('Unknown generator'), { status: 400 });
    return generate(kind, JSON.parse(JSON.stringify(input ?? {}).slice(0, 20000)));
  },

  // Server-sent events: {text} chunks, then {done} or {error}.
  'POST /api/coach': async (req, url, res) => {
    const body = await readJson(req);
    const messages = (Array.isArray(body.messages) ? body.messages : [])
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && text(m.content, 20000))
      .slice(-40)
      .map((m) => ({ role: m.role, content: text(m.content, 20000) }));
    if (messages[0]?.role !== 'user' || messages.at(-1).role !== 'user') throw Object.assign(new Error('Send a message first'), { status: 400 });
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    const event = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
    try {
      const final = await coachStream(messages, (t) => event({ text: t }));
      event(final.stop_reason === 'refusal' ? { error: 'Claude declined to answer that.' } : { done: true });
    } catch (e) {
      event({ error: aiError(e).message });
    }
    res.end();
  },

  'GET /api/image': async (req, url, res) => {
    const p = url.searchParams;
    const w = Math.min(1920, +p.get('w') || 1280), h = Math.min(1080, +p.get('h') || 720);
    const img = await imageBytes(p.get('prompt'), p.get('seed'), w, h);
    res.setHeader('Content-Type', img.type);
    res.setHeader('Cache-Control', 'max-age=86400');
    res.end(img.bytes);
  },

  'GET /api/youtube/auth': (req, url, res) => { res.writeHead(302, { Location: authUrl(req) }).end(); },
  'GET /api/youtube/callback': async (req, url, res) => {
    try {
      await handleCallback(req, url);
      res.writeHead(302, { Location: '/#/settings?connected=1' }).end();
    } catch (e) {
      res.writeHead(302, { Location: `/#/settings?error=${encodeURIComponent(e.message)}` }).end();
    }
  },
  'POST /api/youtube/disconnect': async (req) => { disconnect((await readJson(req)).id); return publicSettings(); },
  'POST /api/youtube/active': async (req) => { useAccount((await readJson(req)).id); return publicSettings(); },
  'POST /api/youtube/upload': (req, url) => uploadVideo(req, url),
  'POST /api/youtube/thumbnail': async (req) => { await setThumbnail(await readJson(req)); return { ok: true }; },

  // Voice cloning via VoiceStudio
  'GET /api/voices/status': () => voices.status(),
  'GET /api/voices/packs': () => voices.listPacks(),
  'POST /api/voices/packs': async (req, url) => voices.createPack({
    name: url.searchParams.get('name'), basis: url.searchParams.get('basis'), refText: url.searchParams.get('refText'),
    audio: await readRaw(req, 60e6), type: req.headers['content-type'],
  }),
  'DELETE /api/voices/packs': async (req, url) => { await voices.deletePack(url.searchParams.get('id')); return { ok: true }; },
  'GET /api/voices/packs/audio': async (req, url, res) => {
    const r = await voices.packAudio(url.searchParams.get('id'));
    res.setHeader('Content-Type', r.headers['content-type'] || 'audio/wav');
    res.end(r.body);
  },
  'GET /api/voices/clips': () => voices.listClips(),
  'POST /api/voices/clips': async (req) => voices.createClip(await readJson(req)),
  'DELETE /api/voices/clips': (req, url) => { voices.deleteClip(url.searchParams.get('id')); return { ok: true }; },
  'GET /api/voices/clips/audio': (req, url, res) => sendWav(res, fs.readFileSync(voices.clipFile(url.searchParams.get('id')))),

  // Research (cached for a day: searches cost YouTube quota)
  'GET /api/research/topics': (req, url) => research.topics(text(url.searchParams.get('q'), 100)),
  'GET /api/research/keywords': (req, url) => research.keywords(need(text(url.searchParams.get('topics'), 500), 'topics is required').split('|').filter(Boolean).slice(0, 5)),
  'GET /api/research/videos': (req, url) => research.videos(need(text(url.searchParams.get('q'), 100), 'q is required'), url.searchParams.get('kind') === 'short' ? 'short' : 'video', period(url)),
  'GET /api/research/channels': (req, url) => research.channels(need(text(url.searchParams.get('q'), 100), 'q is required'), period(url)),

  // Optimize
  'GET /api/optimize/videos': () => optimize.myVideos(),
  'POST /api/optimize/save': async (req) => optimize.save(await readJson(req)),
  'GET /api/optimize/history': (req, url) => optimize.history(url.searchParams.get('id')),
  'GET /api/optimize/comments': (req, url) => optimize.comments(url.searchParams.get('id')),
  'POST /api/optimize/reply': async (req) => optimize.reply(await readJson(req)),
  'POST /api/optimize/tag-scores': async (req) => optimize.tagScores(await readJson(req)),

  // TikTok (through Zernio) and analytics
  'GET /api/tiktok/accounts': () => tiktok.accounts(),
  'GET /api/tiktok/creator': (req, url) => tiktok.creatorInfo(url.searchParams.get('id')),
  'GET /api/tiktok/connect': async (req, url, res) => {
    let to;
    try { to = await tiktok.connectUrl(req); } catch (e) { to = `/#/settings?error=${encodeURIComponent(e.message)}`; }
    res.writeHead(302, { Location: to }).end();
  },
  'GET /api/tiktok/callback': (req, url, res) => { res.writeHead(302, { Location: url.searchParams.get('connected') ? '/#/settings?tiktok=1' : `/#/settings?error=${encodeURIComponent('TikTok was not connected. Try again.')}` }).end(); },
  'POST /api/tiktok/post': (req, url) => tiktok.post(req, url.searchParams),
  'POST /api/tiktok/sync': async (req) => tiktok.sync((await readJson(req)).account),
  'GET /api/analytics/youtube': (req, url) => youtubeAnalytics.analytics(range(url)),
  'GET /api/analytics/tiktok': (req, url) => tiktok.analytics(range(url), url.searchParams.get('account')),

  // Generate & post, schedules, automations
  'GET /api/posts': () => autopost.list(),
  'POST /api/posts': async (req) => autopost.fromClip(await readJson(req)),
  'POST /api/posts/upload': (req, url) => autopost.fromUpload(req, url.searchParams.get('name')),
  'POST /api/posts/edit': async (req) => autopost.edit(await readJson(req)),
  'POST /api/posts/rewrite': async (req) => autopost.rewrite(await readJson(req)),
  'POST /api/ext/next': async (req) => autopost.extNext(await readJson(req)),
  'POST /api/ext/result': async (req) => { const p = autopost.extResult(await readJson(req)); return { status: p.status }; },
  'POST /api/posts/move': async (req) => autopost.move(await readJson(req)),
  'GET /api/calendar': () => ({ posts: autopost.posts().map(({ id, title, name, at, postedAt, status, automation, yt, tt, ext, vertical, problems }) => ({ id, title: title || name, at: status === 'posted' ? postedAt : at, status, automation, yt: yt.length, tt: Object.keys(tt).length, ext: ext || [], vertical, problems })).filter((p) => p.at), slots: autopost.openSlots(32) }),

  // Control room, results, storage
  'GET /api/control': () => control.status(),
  'POST /api/control/autostart': async (req) => { control.autostart((await readJson(req)).on === true); return control.status(); },
  'GET /api/remote': () => remote.state(),
  'POST /api/remote': async (req) => { saveSettings({ remote: (await readJson(req)).on === true ? 'on' : 'off' }); return remote.apply(); },
  'POST /api/remote/new-key': () => remote.newKey(),
  'POST /api/remote/forget': () => remote.forget(),
  'POST /api/remote/reconnect': () => remote.reconnect(),
  'POST /api/remote/test': async () => { if (!(await remote.tell(await control.summary()))) throw Object.assign(new Error('Send any message to your bot in Telegram first, then try again.'), { status: 400 }); return { ok: true }; },
  'POST /api/control/test-alert': () => { control.toast('Clipnaut', 'Alerts work. You will see one when something needs you.'); return { ok: true }; },
  'GET /api/storage': () => control.storage(),
  'POST /api/storage/clean-posted': () => control.cleanPosted(),
  'GET /api/results': (req, url) => results.report(autopost.posts(), text(url.searchParams.get('account'), 200)),
  'GET /api/recap': () => results.recap(autopost.posts(), shorts.list()),
  'POST /api/results/refresh': async (req) => { const { account } = await readJson(req); await results.refresh(autopost.posts()); return results.report(autopost.posts(), text(account, 200)); },
  'POST /api/results/advice': async (req) => {
    const r = results.report(autopost.posts(), text((await readJson(req)).account, 200));
    if (r.rows.length < 3) throw Object.assign(new Error('At least 3 posted videos with numbers are needed first.'), { status: 400 });
    const pick = ({ title, views, likes, comments, seconds, kind, platform, at }) => ({ title, views, likes, comments, seconds, kind, platform, posted: new Date(at).toString().slice(0, 21) });
    const best = [...r.rows].sort((a, b) => b.views - a.views);
    return generate('advice', { best: best.slice(0, 8).map(pick), worst: best.slice(-5).map(pick), averageViewsByHour: r.hours, byWeekday: r.weekdays, byLength: r.lengths, byKind: r.kinds }, { strong: true });
  },
  'POST /api/posts/by-hand': async (req) => autopost.postedByHand(await readJson(req)),
  'POST /api/posts/thumb': async (req) => autopost.newThumb(await readJson(req)),
  'DELETE /api/posts': (req, url) => { autopost.remove(url.searchParams.get('id')); return { ok: true }; },
  'GET /api/posts/video': (req, url, res) => sendVideo(req, res, autopost.videoPath(url.searchParams.get('id'))),
  'GET /api/posts/thumb': (req, url, res) => { const t = autopost.thumb(url.searchParams.get('id')); sendVideo(req, res, t.file, t.type); },
  'POST /api/automations': async (req) => autopost.saveAutomation(await readJson(req)),
  'POST /api/automations/run': async (req) => autopost.runNow((await readJson(req)).id),
  'POST /api/automations/idea': async (req) => autopost.addIdea(await readJson(req)),
  'GET /api/radar': (req, url) => radar.ideas(text(url.searchParams.get('niche'), 100) || autopost.automations().find((a) => a.niche?.length)?.niche[0] || ''), // no niche: the first automation's
  'DELETE /api/automations': (req, url) => { autopost.removeAutomation(url.searchParams.get('id')); return { ok: true }; },

  // Second videos for split-screen clips
  'GET /api/under': () => ({ videos: under.list(), kinds: under.kinds() }),
  'POST /api/under': (req, url) => under.upload(req, url.searchParams.get('name')),
  'POST /api/under/generate': async (req) => under.generate((await readJson(req)).kind),
  'DELETE /api/under': (req, url) => { under.remove(url.searchParams.get('id')); return { ok: true }; },
  'GET /api/under/media': (req, url, res) => sendVideo(req, res, under.mediaPath(url.searchParams.get('id'))),

  // AI video studio
  'GET /api/studio': () => studio.options(),
  'POST /api/studio': async (req) => { const { made, ...o } = await readJson(req); return shorts.createFromTopic(new URLSearchParams(o), made); },
  'POST /api/studio/ideas': async (req) => { const b = await readJson(req); return { ideas: await studio.ideas(need(text(b.niche, 200), 'Write a niche first.'), []) }; },

  // Saved looks
  'GET /api/presets': () => presets.list(),
  'POST /api/presets': async (req) => presets.add(await readJson(req)),
  'DELETE /api/presets': (req, url) => presets.remove(url.searchParams.get('id')),

  // Music
  'GET /api/music': () => ({ tracks: music.list(), moods: music.moods() }),
  'POST /api/music': (req, url) => music.upload(req, url.searchParams.get('name')),
  'POST /api/music/generate': async (req) => music.generate((await readJson(req)).mood),
  'DELETE /api/music': (req, url) => { music.remove(url.searchParams.get('id')); return { ok: true }; },
  'GET /api/music/media': (req, url, res) => sendVideo(req, res, music.mediaPath(url.searchParams.get('id')), 'audio/mp4'),

  // Banners
  'GET /api/banners': () => banners.list(),
  'POST /api/banners': async (req, url) => banners.create(await readRaw(req, 100e6), req.headers['content-type'], JSON.parse(url.searchParams.get('settings') || '{}')),
  'POST /api/banners/update': async (req) => banners.update(await readJson(req)),
  'POST /api/banners/media': async (req, url) => banners.replaceMedia(url.searchParams.get('id'), await readRaw(req, 100e6), req.headers['content-type']),
  'DELETE /api/banners': (req, url) => { banners.remove(url.searchParams.get('id')); return { ok: true }; },
  'GET /api/banners/media': (req, url, res) => { const id = url.searchParams.get('id'); sendVideo(req, res, banners.mediaPath(id), banners.get(id).type); },

  // Shorts maker
  'GET /api/shorts': () => shorts.list(),
  'POST /api/shorts': (req, url) => shorts.create(req, url.searchParams),
  'POST /api/shorts/link': async (req) => shorts.createFromLink(new URLSearchParams(await readJson(req))),
  'GET /api/shorts/text': (req, url) => shorts.clipText(url.searchParams.get('id'), url.searchParams.get('clip')),
  'POST /api/shorts/clip': async (req) => shorts.editClip(await readJson(req)),
  'POST /api/shorts/rerender': async (req) => shorts.rerender(await readJson(req)),
  'DELETE /api/shorts': (req, url) => { shorts.remove(url.searchParams.get('id')); return { ok: true }; },
  'GET /api/shorts/file': (req, url, res) => sendVideo(req, res, shorts.clipPath(url.searchParams.get('id'), url.searchParams.get('clip'))),
};

// Streams an mp4 with Range support so the browser's player can seek.
function sendVideo(req, res, file, type = 'video/mp4') {
  const size = fs.statSync(file).size;
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  const start = m && m[1] ? +m[1] : 0, last = m && m[2] ? Math.min(+m[2], size - 1) : size - 1;
  // Short pieces: a paused player would otherwise keep the file open, and Windows then refuses to replace it.
  const end = m ? Math.min(last, start + 2e6 - 1) : last;
  if (start > end) return res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
  res.writeHead(m ? 206 : 200, {
    'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1,
    ...(m && { 'Content-Range': `bytes ${start}-${end}/${size}` }),
  });
  pipeline(fs.createReadStream(file, { start, end }), res, () => {}); // closes the file when the browser goes away
}

const EXTENSION = 'chrome-extension://caeilhbechgnpfpkigmeiglcbjkamhni'; // the id from "key" in extension/manifest.json

export async function apiMiddleware(req, res, next) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const handler = routes[`${req.method} ${url.pathname}`];
  if (!handler) return url.pathname.startsWith('/api/') ? send(res, 404, { error: 'Not found' }) : next();
  // Block other websites from posting to this local app (CSRF).
  const origin = req.headers.origin, extension = origin === EXTENSION && url.pathname.startsWith('/api/ext/');
  if (req.method !== 'GET' && origin && !extension && new URL(origin).host !== req.headers.host) return send(res, 403, { error: 'Forbidden' });
  try {
    const out = await handler(req, url, res);
    if (!res.writableEnded && !res.headersSent) send(res, 200, out);
  } catch (e) {
    const { status, message } = aiError(e);
    if (!res.headersSent) send(res, status, { error: message });
    else res.end();
  }
}
