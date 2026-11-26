// How posted videos do: views, likes and comments, read every few hours from YouTube (API) and TikTok (public profile page).
// Kept in <data folder>/posts/results.json under "<post id>|<account>".
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { run } from './ffmpeg.js';
import { yt } from './youtube.js';
import { getSettings } from './settings.js';
import { similarity } from './guard.js';
import * as tiktok from './tiktok.js';
import { DATA } from './paths.js';

const FILE = path.join(process.env.GROWTHLAB_POSTS || path.join(DATA, 'posts'), 'results.json');
const read = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return { last: 0, rows: {} }; } };
const save = (x) => { fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(x)); fs.renameSync(`${FILE}.tmp`, FILE); };
const HOUR = 3600000;

export function record(rows, key, n, now = Date.now()) {
  const old = rows[key] || { history: [] };
  rows[key] = { ...old, ...n, at: now, history: [...old.history, [now, n.views]].slice(-120) };
}

// Which video on a TikTok profile a post became: same words, or posted at about the same time.
export function matchTikTok(post, at, videos) {
  const near = videos.filter((v) => at && Math.abs(v.at - at) < 45 * 60000).sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at));
  return videos.find((v) => similarity(v.caption, post.caption) > 0.6 && (!at || v.at > at - HOUR)) || near[0] || null;
}

// Public numbers of an account's newest videos.
async function tiktokVideos(name) {
  if (!/^[\w.]{2,24}$/.test(name)) return [];
  const j = JSON.parse(await run('yt-dlp', ['--ignore-config', '--no-warnings', '--flat-playlist', '--playlist-end', '60', '-J', `https://www.tiktok.com/@${name}`]));
  return (j.entries || []).map((e) => ({ id: String(e.id), caption: e.title || e.description || '', at: (e.timestamp || 0) * 1000, views: e.view_count || 0, likes: e.like_count || 0, comments: e.comment_count || 0 }));
}

export async function collect(posts) {
  const x = read(), problems = [], done = posts.filter((p) => Object.keys(p.results || {}).length);
  const ytIds = new Map();
  for (const p of done) for (const [k, r] of Object.entries(p.results)) { const id = /(?:v=|youtu\.be\/|shorts\/)([\w-]{11})/.exec(r.url || '')?.[1]; if (id) ytIds.set(id, `${p.id}|${k}`); }
  const ids = [...ytIds.keys()];
  for (let i = 0; i < ids.length; i += 50) {
    try {
      for (const v of await yt('videos', { part: 'statistics', id: ids.slice(i, i + 50).join(',') }, getSettings().youtubeApiKey || 'none')) record(x.rows, ytIds.get(v.id), { platform: 'YouTube', url: `https://youtu.be/${v.id}`, views: +v.statistics.viewCount || 0, likes: +v.statistics.likeCount || 0, comments: +v.statistics.commentCount || 0 });
    } catch (e) { problems.push(`YouTube: ${e.message}`); }
  }
  // TikTok names: written for the extension, or looked up for accounts connected through Zernio.
  const zernio = done.some((p) => Object.keys(p.tt || {}).length) ? await tiktok.accounts().catch(() => []) : [];
  const nameOf = (k) => (k.startsWith('ext:') ? k.slice(4) : zernio.find((a) => a.id === k)?.username || '').replace(/^@/, '').toLowerCase();
  const byName = new Map();
  for (const p of done) for (const k of Object.keys(p.results)) { const n = (k.startsWith('ext:') || p.tt?.[k]) && nameOf(k); if (n) byName.set(n, [...(byName.get(n) || []), [p, k]]); }
  for (const [name, list] of byName) {
    let videos;
    try { videos = await tiktokVideos(name); } catch { problems.push(`TikTok @${name}: the public profile could not be read.`); continue; }
    const used = new Set();
    for (const [p, k] of list.sort((a, b) => (b[0].postedAt || 0) - (a[0].postedAt || 0))) {
      const v = matchTikTok(p, p.results[k].at || p.postedAt, videos.filter((y) => !used.has(y.id)));
      if (!v) continue;
      used.add(v.id);
      const wrong = p.caption && similarity(v.caption, p.caption) < 0.3;
      record(x.rows, `${p.id}|${k}`, { platform: 'TikTok', name: `@${name}`, url: `https://www.tiktok.com/@${name}/video/${v.id}`, views: v.views, likes: v.likes, comments: v.comments, warning: wrong ? `TikTok shows the caption "${v.caption.slice(0, 60)}".` : null });
    }
  }
  x.last = Date.now(); x.problems = problems;
  save(x);
  return x;
}

let busy = null;
export const refresh = (posts) => (busy ??= collect(posts).finally(() => { busy = null; }));
// Every 3 hours, and 12 minutes after something new went out.
export function maybe(posts, now = Date.now()) {
  const x = read(), fresh = posts.some((p) => p.postedAt && now - p.postedAt > 12 * 60000 && p.postedAt + 12 * 60000 > x.last);
  if ((now - x.last > 3 * HOUR || fresh) && posts.some((p) => Object.keys(p.results || {}).length)) refresh(posts).catch((e) => console.error('Results:', e.message));
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const avg = (l) => Math.round(l.reduce((s, r) => s + r.views, 0) / Math.max(1, l.length));
const group = (rows, key) => Object.entries(Object.groupBy(rows, key)).map(([name, l]) => ({ name, count: l.length, views: avg(l) }));

// Total views of the given videos at each moment numbers were read (a video counts from its first reading).
export function timeline(rows) {
  const times = [...new Set(rows.flatMap((r) => r.history.map(([t]) => Math.round(t / 600000) * 600000)))].sort((a, b) => a - b).slice(-200);
  return times.map((t) => ({ t, views: rows.reduce((s, r) => s + (r.history.filter(([h]) => Math.round(h / 600000) * 600000 <= t).at(-1)?.[1] || 0), 0) }));
}

// account: "<platform> <name>" from channels, to see one channel; nothing for all of them.
export function report(posts, account) {
  const x = read(), by = new Map(posts.map((p) => [p.id, p])), channel = new Map(getSettings().youtubeAccounts.map((a) => [a.id, a.title]));
  const all = Object.entries(x.rows).flatMap(([k, r]) => {
    const [id, account] = k.split('|'), p = by.get(id);
    if (!p) return [];
    const at = p.results?.[account]?.at || p.postedAt || r.at;
    return [{ id, account: r.name || channel.get(account) || account.replace(/^ext:/, ''), title: p.title, at, seconds: Math.round(p.seconds || 0), automation: p.automation || 'By hand', kind: p.ai ? 'AI video' : 'Clip', platform: r.platform, url: r.url, views: r.views, likes: r.likes, comments: r.comments, warning: r.warning, history: r.history }];
  }).sort((a, b) => b.at - a.at);
  for (const r of all) r.day = Math.max(0, viewsAt(r, Date.now()) - viewsAt(r, Date.now() - DAY)); // views won in the last 24 hours
  const channels = group(all, (r) => `${r.platform} ${r.account}`).sort((a, b) => b.count - a.count);
  const rows = account ? all.filter((r) => `${r.platform} ${r.account}` === account) : all, sum = (k) => rows.reduce((s, r) => s + (r[k] || 0), 0);
  return {
    last: x.last, problems: x.problems || [], rows, channels, account: account || '', timeline: timeline(rows),
    best: [...rows].sort((a, b) => b.views - a.views).slice(0, 8).map(({ id, title, views, url, platform, account: name }) => ({ id, title, views, url, platform, account: name })),
    engagement: sum('views') ? +((100 * (sum('likes') + sum('comments'))) / sum('views')).toFixed(1) : 0,
    total: { videos: rows.length, views: rows.reduce((s, r) => s + r.views, 0), likes: rows.reduce((s, r) => s + r.likes, 0), comments: rows.reduce((s, r) => s + r.comments, 0) },
    hours: group(rows, (r) => `${String(new Date(r.at).getHours()).padStart(2, '0')}:00`).sort((a, b) => a.name.localeCompare(b.name)),
    weekdays: group(rows, (r) => DAYS[new Date(r.at).getDay()]).sort((a, b) => DAYS.indexOf(a.name) - DAYS.indexOf(b.name)),
    lengths: group(rows, (r) => (r.seconds < 20 ? 'Under 20 s' : r.seconds < 35 ? '20-35 s' : r.seconds < 60 ? '35-60 s' : 'Over 60 s')),
    kinds: group(rows, (r) => r.kind), automations: group(rows, (r) => r.automation), accounts: group(rows, (r) => `${r.platform} ${r.account}`),
  };
}

// ---------- the last day, the streak and tips (Home and the morning message) ----------
const DAY = 24 * HOUR;
const short = (n) => Intl.NumberFormat('en', { notation: 'compact' }).format(n || 0);
// A video's views at a moment: 0 before it was posted, else its last reading before then. Before its first reading
// the first reading is the best guess: views it won before Clipnaut read it are never counted as new.
const viewsAt = (r, t) => (t < (r.at || 0) ? 0 : (r.history.filter(([h]) => h <= t).at(-1) || r.history[0])?.[1] || 0);

// Views won in the last day and in the day before it. A platform can show fewer views later (hidden ones): never below 0.
export function gained(rows, now = Date.now()) {
  const won = (r, from, to) => Math.max(0, viewsAt(r, to) - viewsAt(r, from));
  const list = rows.map((r) => ({ r, day: won(r, now - DAY, now), before: won(r, now - 2 * DAY, now - DAY) }));
  const best = list.reduce((b, x) => (x.day > (b?.day || 0) ? x : b), null);
  return { day: list.reduce((s, x) => s + x.day, 0), before: list.reduce((s, x) => s + x.before, 0), best: best && { title: best.r.title, views: best.day, url: best.r.url, platform: best.r.platform } };
}

// Days in a row with a post (today counts once something went out), and the next views goal.
const GOALS = [100, 500, 1e3, 5e3, 1e4, 5e4, 1e5, 5e5, 1e6, 5e6, 1e7, 1e8];
export function journey(posts, views, now = Date.now()) {
  const posted = posts.filter((p) => p.status === 'posted' && p.postedAt), days = new Set(posted.map((p) => new Date(p.postedAt).toDateString()));
  const d = new Date(now);
  if (!days.has(d.toDateString())) d.setDate(d.getDate() - 1); // today's post may still come
  let streak = 0;
  while (days.has(d.toDateString())) { streak++; d.setDate(d.getDate() - 1); }
  const goal = GOALS.find((g) => g > views) || views;
  return { streak, posts: posted.length, views, goal, progress: goal ? Math.floor((100 * views) / goal) : 0 };
}

// Plain sentences about what works best, from groups of at least two videos. Only clear differences are told.
export function insights(r) {
  const out = [], avg = r.total.videos ? r.total.views / r.total.videos : 0;
  const top = (groups) => groups.filter((g) => g.count >= 2).sort((a, b) => b.views - a.views);
  const times = (a, b) => `${(a / b).toFixed(a / b < 10 ? 1 : 0)}×`;
  const [hi, ...kinds] = top(r.kinds), lo = kinds.at(-1);
  if (lo && hi.views >= 1.5 * lo.views && hi.views >= 10) out.push({ text: `${hi.name}s get ${lo.views ? times(hi.views, lo.views) : 'far'} more views than ${lo.name.toLowerCase()}s: ${short(hi.views)} vs ${short(lo.views)} on average.` });
  const accounts = top(r.accounts);
  if (!r.account && accounts.length > 1 && accounts[0].views >= 1.5 * accounts.at(-1).views && accounts[0].views >= 10) out.push({ text: `${accounts[0].name} does best: ${short(accounts[0].views)} views per video (${accounts.at(-1).name}: ${short(accounts.at(-1).views)}).` });
  const [hour] = top(r.hours);
  if (hour && r.hours.length > 1 && hour.views >= 1.3 * avg && avg > 0) out.push({ text: `Posts around ${hour.name} do best: ${times(hour.views, avg)} your average.`, href: '#/autopost', label: 'Times' });
  const [length] = top(r.lengths);
  if (length && r.lengths.length > 1 && length.views >= 1.3 * avg && avg > 0) out.push({ text: `Videos ${/^(Under|Over)/.test(length.name) ? length.name.toLowerCase() : `of ${length.name}`} do best: ${times(length.views, avg)} your average.` });
  const best = r.best[0];
  if (best?.views > 0) out.push({ text: `Your best video so far: "${best.title}" with ${short(best.views)} views.`, href: `#/studio?like=${encodeURIComponent(best.title)}`, label: 'Ideas like it' });
  return out;
}

// The last day for Home: views won, what went out, what was made, the streak and tips.
export function recap(posts, jobs, now = Date.now()) {
  const r = report(posts), g = gained(r.rows, now), j = journey(posts, r.total.views, now), since = now - DAY;
  return {
    last: r.last, views: g.day, before: g.before, best: g.best,
    posted: posts.filter((p) => p.status === 'posted' && p.postedAt > since).sort((a, b) => b.postedAt - a.postedAt).map((p) => ({ id: p.id, title: p.title || p.name, at: p.postedAt })),
    made: jobs.filter((x) => x.status === 'done' && x.createdAt > since).length,
    streak: j.streak, posts: j.posts, total: j.views, goal: j.goal, progress: j.progress, insights: insights(r),
  };
}

// Titles that did best for one automation: the AI learns from them.
export function winners(posts, autoId) {
  const rows = report(posts.filter((p) => p.autoId === autoId)).rows.filter((r) => r.views > 0), mid = avg(rows);
  return rows.length < 5 ? [] : [...rows].sort((a, b) => b.views - a.views).filter((r) => r.views > mid).slice(0, 5).map((r) => r.title);
}
