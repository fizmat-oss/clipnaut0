import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cn-results-'));
process.env.GROWTHLAB_POSTS = path.join(root, 'posts');
process.env.GROWTHLAB_SETTINGS = path.join(root, 'settings.json');
fs.writeFileSync(process.env.GROWTHLAB_SETTINGS, JSON.stringify({ youtubeAccounts: [] }));
const { gained, journey, insights } = await import('./results.js');
test.after(() => fs.rmSync(root, { recursive: true, force: true }));

const H = 3600000, NOW = new Date(2026, 10, 26, 22, 0).getTime();

test('views won in the last day and the day before, never below zero, never counting unmeasured views', () => {
  const rows = [
    { title: 'A', at: NOW - 50 * H, history: [[NOW - 47 * H, 4], [NOW - 30 * H, 10], [NOW - 20 * H, 50], [NOW - H, 80]] }, // 70 today, 6 the day before
    { title: 'B', at: NOW - 3 * H, history: [[NOW - 2 * H, 5]] }, // posted today: all 5 are new
    { title: 'C', at: NOW - 50 * H, history: [[NOW - 30 * H, 100], [NOW - H, 90]] }, // the platform hid some: 0, not -10
    { title: 'D', at: NOW - 72 * H, history: [[NOW - 10 * H, 500], [NOW - H, 520]] }, // read first today: only the 20 since then
  ];
  const g = gained(rows, NOW);
  assert.equal(g.day, 95);
  assert.equal(g.before, 6);
  assert.equal(g.best.title, 'A');
  assert.equal(gained([], NOW).best, null);
});

test('the streak counts days in a row with a post; today may still come', () => {
  const day = (n) => new Date(2026, 10, 26 - n, 12, 0).getTime();
  const posted = (...days) => days.map((n) => ({ status: 'posted', postedAt: day(n) }));
  assert.equal(journey(posted(0, 1, 2, 4), 0, NOW).streak, 3);
  assert.equal(journey(posted(1, 2), 0, NOW).streak, 2); // nothing yet today
  assert.equal(journey(posted(2, 3), 0, NOW).streak, 0); // yesterday was missed
  assert.equal(journey([{ status: 'error', postedAt: day(0) }], 0, NOW).streak, 0);
  assert.deepEqual(journey([], 2695, NOW), { streak: 0, posts: 0, views: 2695, goal: 5000, progress: 53 });
  assert.equal(journey([], 0, NOW).goal, 100);
});

test('tips only tell clear differences between groups of two or more videos', () => {
  const r = {
    account: '', total: { videos: 6, views: 1200 },
    kinds: [{ name: 'AI video', count: 3, views: 390 }, { name: 'Clip', count: 3, views: 10 }],
    accounts: [{ name: 'TikTok @a', count: 4, views: 300 }, { name: 'TikTok @b', count: 2, views: 6 }, { name: 'YouTube X', count: 1, views: 900 }],
    hours: [{ name: '18:00', count: 2, views: 500 }, { name: '12:00', count: 4, views: 50 }],
    lengths: [{ name: 'Under 20 s', count: 2, views: 210 }, { name: '20-35 s', count: 4, views: 195 }],
    best: [{ title: 'Sign flip', views: 635 }],
  };
  const texts = insights(r).map((x) => x.text);
  assert.deepEqual(texts, [
    'AI videos get 39× more views than clips: 390 vs 10 on average.',
    'TikTok @a does best: 300 views per video (TikTok @b: 6).',
    'Posts around 18:00 do best: 2.5× your average.',
    'Your best video so far: "Sign flip" with 635 views.',
  ]);
  assert.equal(insights(r).at(-1).href, '#/studio?like=Sign%20flip');
  const flat = { ...r, kinds: [{ name: 'Clip', count: 6, views: 200 }], accounts: [], hours: [{ name: '18:00', count: 6, views: 200 }], lengths: [], best: [] };
  assert.deepEqual(insights(flat), []);
});
