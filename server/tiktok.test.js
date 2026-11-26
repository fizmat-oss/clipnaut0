import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Readable } from 'node:stream';

const ID = 'a'.repeat(24);
const seen = [];
let failPost = false;
const server = http.createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  seen.push({ at: `${req.method} ${req.url.split('?')[0]}`, body, auth: req.headers.authorization });
  const send = (o) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
  const base = `http://127.0.0.1:${server.address().port}`;
  if (req.url.startsWith('/accounts/follower-stats')) return send({ accounts: [{ _id: ID, currentFollowers: 12 }], stats: { [ID]: [{ date: '2026-11-20', followers: 10 }] } });
  if (req.url.startsWith('/accounts')) return send({ accounts: [{ _id: ID, username: 'me' }] });
  if (req.url.startsWith('/media/presign')) return send({ uploadUrl: `${base}/put`, publicUrl: 'https://cdn/x.mp4' });
  if (req.url.startsWith('/analytics/tiktok')) return send({ metrics: { video_views: { values: [{ date: '2026-11-20', value: 30 }, { date: '2026-11-21', value: 40 }, { date: '2026-11-22', value: 0 }] }, likes: { values: [{ date: '2026-11-20', value: 1 }, { date: '2026-11-21', value: 2 }] } } });
  if (req.url.startsWith('/analytics')) return send({ overview: {}, posts: [{ _id: 'p', content: 'hi', platformPostUrl: 'javascript:alert(1)', analytics: { views: 5 } }] });
  if (req.url.startsWith('/posts')) return send({ post: { status: failPost ? 'failed' : 'published', platforms: [{ status: failPost ? 'failed' : 'published', errorMessage: 'nope' }] } });
  return res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
process.env.ZERNIO_API = `http://127.0.0.1:${server.address().port}`;
const tt = await import('./tiktok.js');
test.after(() => server.close());

const good = { account: ID, privacy: 'PUBLIC_TO_EVERYONE', consent: 'true', caption: 'Hello #x', comment: 'true' };
const upload = (p) => tt.post(Object.assign(Readable.from([Buffer.from('video')]), { headers: { 'content-length': '5', 'content-type': 'video/mp4' } }), new URLSearchParams(p));

test('posting needs an account, an audience and consent, and uploads nothing without them', async () => {
  for (const bad of [{ consent: '' }, { privacy: '' }, { account: '../x' }]) await assert.rejects(upload({ ...good, ...bad }));
  assert.equal(seen.length, 0);
});

test('posting uploads the file without the key, then publishes it', async () => {
  assert.deepEqual(await upload(good), { status: 'published', url: null });
  assert.deepEqual(seen.map((s) => s.at), ['POST /media/presign', 'PUT /put', 'POST /posts']);
  assert.equal(seen[1].body, 'video');
  assert.equal(seen[1].auth, undefined);
  const b = JSON.parse(seen[2].body);
  assert.deepEqual([b.content, b.tiktokSettings.allow_comment, b.tiktokSettings.allow_duet, b.mediaItems[0].url], ['Hello #x', true, false, 'https://cdn/x.mp4']);
  failPost = true;
  await assert.rejects(upload(good), /nope/);
});

test('period totals are what TikTok counted in the period, without days it has not counted yet', async () => {
  const { period } = await tt.analytics(28);
  assert.deepEqual([period.views, period.likes, period.to, period.daily.length], [70, 3, '2026-11-21', 2]);
  assert.equal(tt.dailyTotals({}), null);
});

test('analytics drops unsafe links', async () => {
  const a = await tt.analytics(28);
  assert.deepEqual([a.posts[0].url, a.posts[0].views, a.account.followers, a.followers], [null, 5, 12, [{ day: '2026-11-20', value: 10 }]]);
});
