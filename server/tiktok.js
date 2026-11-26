// TikTok posting and analytics through Zernio (its TikTok app is approved; a personal app would only post privately).
import crypto from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import { getSettings } from './settings.js';

const API = process.env.ZERNIO_API || 'https://zernio.com/api/v1'; // the variable is for tests
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
export const checkId = (id) => { if (!/^[0-9a-f]{24}$/i.test(id || '')) throw fail('Choose a TikTok account.'); return id; };

async function call(path, { method = 'GET', body, headers } = {}) {
  const key = getSettings().zernioKey || (process.env.ZERNIO_API && 'test');
  if (!key) throw fail('Add your Zernio key in Settings to use TikTok.');
  let res;
  try {
    res = await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${key}`, ...(body && { 'Content-Type': 'application/json' }), ...headers }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(280000) });
  } catch (e) { throw fail(`Could not reach Zernio: ${e.name === 'TimeoutError' ? 'it took too long. Check your TikTok profile before posting again.' : e.message}`, 502); }
  const j = await res.json().catch(() => ({}));
  if (res.status === 401) throw fail('Your Zernio key was rejected. Check it in Settings.');
  if (!res.ok) throw fail(`Zernio: ${j.error?.message || j.error || j.message || res.status}`, 502);
  return j;
}

export async function accounts() {
  const j = await call('/accounts?platform=tiktok');
  return (j.accounts || []).map((a) => ({ id: a._id, username: a.username || a.displayName || 'TikTok', followers: a.followersCount ?? a.currentFollowers ?? null }));
}

// Zernio's sign-in page for TikTok; the user logs in on TikTok itself.
export async function connectUrl(req) {
  const { profiles = [] } = await call('/profiles');
  const p = profiles.find((x) => x.isDefault) || profiles[0];
  if (!p) throw fail('Your Zernio account has no profile yet. Open zernio.com once and create one.');
  const { authUrl } = await call(`/connect/tiktok?${new URLSearchParams({ profileId: p._id, redirect_url: `http://${req.headers.host}/api/tiktok/callback` })}`);
  if (!/^https:\/\//.test(authUrl || '')) throw fail('Zernio did not return a sign-in link.', 502);
  return authUrl;
}

export const creatorInfo = (id) => call(`/accounts/${checkId(id)}/tiktok/creator-info?mediaType=video`);

// TikTok requires the person to choose who can see the video and to agree, so nothing here has a default.
export function postBody(p, mediaUrl, cover) {
  const privacy = p.get('privacy');
  if (!['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'FOLLOWER_OF_CREATOR', 'SELF_ONLY'].includes(privacy)) throw fail('Choose who can see the TikTok.');
  if (p.get('consent') !== 'true') throw fail("Tick the box to agree to TikTok's posting terms.");
  const on = (k) => p.get(k) === 'true';
  return {
    content: (p.get('caption') || '').trim().slice(0, 2200),
    mediaItems: [{ type: 'video', url: mediaUrl }],
    platforms: [{ platform: 'tiktok', accountId: checkId(p.get('account')) }],
    tiktokSettings: {
      privacy_level: privacy, allow_comment: on('comment'), allow_duet: on('duet'), allow_stitch: on('stitch'),
      content_preview_confirmed: true, express_consent_given: true, ...(cover && { video_cover_image_url: cover }),
    },
    publishNow: true,
  };
}

function put(url, req, type, size) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const out = (u.protocol === 'http:' ? http : https).request(u, { method: 'PUT', headers: { 'Content-Type': type, 'Content-Length': size } }, (res) => {
      res.resume();
      res.on('end', () => (res.statusCode < 300 ? resolve() : reject(fail(`Upload failed (${res.statusCode}).`, 502))));
    });
    out.on('error', reject);
    req.on('error', reject);
    req.on('aborted', () => { out.destroy(); reject(fail('Upload was interrupted.')); });
    req.pipe(out);
  });
}

// key: the same key never posts twice. cover: { bytes, type }.
export async function post(req, p, { key = crypto.randomUUID(), cover } = {}) {
  const size = Number(req.headers['content-length']);
  if (!size) throw fail('No video file received.');
  const type = ['video/mp4', 'video/webm', 'video/quicktime'].includes(req.headers['content-type']) ? req.headers['content-type'] : 'video/mp4';
  postBody(p, ''); // refuse bad input before uploading anything
  const m = await call('/media/presign', { method: 'POST', body: { filename: `clip-${Date.now()}.${{ 'video/webm': 'webm', 'video/quicktime': 'mov' }[type] || 'mp4'}`, contentType: type, size } });
  if (!m.uploadUrl || !m.publicUrl) throw fail('Zernio did not accept the upload.', 502);
  await put(m.uploadUrl, req, type, size);
  const coverUrl = cover && await uploadCover(cover).catch(() => null); // without it TikTok uses a frame of the video
  const j = await call('/posts', { method: 'POST', body: postBody(p, m.publicUrl, coverUrl), headers: { 'Idempotency-Key': key } });
  const r = j.post?.platforms?.[0] || {};
  if (r.status === 'failed' || j.post?.status === 'failed') throw fail(`TikTok refused the post: ${r.errorMessage || 'no reason given'}`, 502);
  return { status: r.status || j.post?.status || 'sent', url: r.platformPostUrl || null };
}

async function uploadCover({ bytes, type }) {
  const m = await call('/media/presign', { method: 'POST', body: { filename: `cover-${Date.now()}.${type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg'}`, contentType: type, size: bytes.length } });
  const r = await fetch(m.uploadUrl, { method: 'PUT', headers: { 'Content-Type': type }, body: bytes });
  if (!r.ok) throw fail(`Cover upload failed (${r.status}).`, 502);
  return m.publicUrl;
}

// Asks Zernio to fetch the newest posts from TikTok now.
export const sync = async (account) => { await call('/posts/sync-external', { method: 'POST', body: { accountId: checkId(account) } }); return { ok: true }; };

// TikTok reports whole days, 1-2 days late; days it has not counted yet come back as 0 at the end.
export function dailyTotals(metrics = {}) {
  const rows = metrics.video_views?.values || [];
  let n = rows.length;
  while (n && !rows[n - 1].value && rows.length - n < 3) n--;
  const days = rows.slice(0, n), last = days.at(-1)?.date || null;
  const sum = (k) => (metrics[k]?.values || []).filter((v) => v.date <= last).reduce((t, v) => t + (v.value || 0), 0);
  return last && { views: sum('video_views'), likes: sum('likes'), comments: sum('comments'), shares: sum('shares'), profileViews: sum('profile_views'), from: days[0].date, to: last, daily: days.map((d) => ({ day: d.date, value: d.value })) };
}

// No account: the first one.
export async function analytics(days, account) {
  const list = await accounts(), me = list.find((x) => x.id === account) || list[0];
  if (!me) return { accounts: [], posts: [], followers: [] };
  const day = (ago) => new Date(Date.now() - ago * 86400000).toISOString().slice(0, 10), from = day(days);
  const page = (n) => call(`/analytics?${new URLSearchParams({ platform: 'tiktok', accountId: me.id, fromDate: day(365), limit: 100, page: n, sortBy: 'date', order: 'desc' })}`);
  const [first, f, ins] = await Promise.all([
    page(1),
    call(`/accounts/follower-stats?${new URLSearchParams({ accountIds: me.id, fromDate: from, granularity: 'daily' })}`).catch(() => ({})), // follower history is optional
    call(`/analytics/tiktok/account-insights?${new URLSearchParams({ accountId: me.id, metrics: 'video_views,likes,comments,shares,profile_views', fromDate: day(Math.min(days, 89)), toDate: day(1), metricType: 'time_series' })}`).catch((e) => ({ problem: e.message })),
  ]);
  const all = [...(first.posts || [])];
  for (let n = 2; n <= Math.min(20, first.pagination?.pages || 1); n++) all.push(...((await page(n)).posts || [])); // up to 2,000 videos
  const acc = f.accounts?.find((y) => y._id === me.id);
  return {
    accounts: list,
    account: { ...me, followers: acc?.currentFollowers ?? me.followers },
    profile: { videos: acc?.accountStats?.videoCount ?? null, likes: acc?.accountStats?.likesCount ?? null },
    period: dailyTotals(ins.metrics), problem: ins.problem || null,
    followers: (f.stats?.[me.id] || []).map((d) => ({ day: String(d.date).slice(0, 10), value: d.followers })),
    lastSync: first.overview?.lastSync || null,
    tracked: all.length, oldest: all.reduce((m, x) => (!m || x.publishedAt < m ? x.publishedAt : m), null),
    posts: all.filter((x) => !x.publishedAt || x.publishedAt >= from).map((x) => ({
      id: x._id, title: (x.content || '').slice(0, 120), url: /^https:\/\//.test(x.platformPostUrl || '') ? x.platformPostUrl : null, at: x.publishedAt,
      views: x.analytics?.views ?? null, likes: x.analytics?.likes ?? null, comments: x.analytics?.comments ?? null, shares: x.analytics?.shares ?? null, saves: x.analytics?.saves ?? null,
      updated: x.analytics?.lastUpdated ? Date.parse(x.analytics.lastUpdated) : null,
    })),
  };
}
