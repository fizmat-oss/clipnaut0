import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-night-'));
process.env.GROWTHLAB_POSTS = path.join(root, 'posts');
process.env.GROWTHLAB_SETTINGS = path.join(root, 'settings.json');
fs.writeFileSync(process.env.GROWTHLAB_SETTINGS, JSON.stringify({ youtubeAccounts: [{ id: 'A', title: 'Mine' }] }));
const guard = await import('./guard.js'), results = await import('./results.js'), ap = await import('./autopost.js'), control = await import('./control.js');
test.after(() => fs.rmSync(root, { recursive: true, force: true }));

const ID = '22222222-2222-2222-2222-222222222222', DIR = path.join(root, 'posts', ID);
const put = (x) => { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, 'video.mp4'), 'x'); fs.writeFileSync(path.join(DIR, 'post.json'), JSON.stringify({ id: ID, createdAt: 1, status: 'review', yt: [], tt: {}, results: {}, errors: {}, title: 'T', ...x })); };
const get = () => ap.posts().find((p) => p.id === ID);

test('guard: twins, blocked words and AI mistakes are found; normal texts pass', () => {
  const text = 'the slowest spaceship ever built would need eighty thousand years to reach the next star from here today';
  assert.deepEqual(guard.textProblems({ title: 'A', text }, [{ title: 'B', text: 'something else entirely about cats and their funny little naps in the afternoon sun' }]), []);
  assert.match(guard.textProblems({ title: 'A', text }, [{ title: 'B', text: `well ${text} my friends` }])[0], /Looks the same as "B"/);
  assert.match(guard.textProblems({ title: 'Cat kills time' }, [], 'kills, foo')[0], /kills/);
  assert.deepEqual(guard.textProblems({ title: 'Skills' }, [], 'kills'), []);
  assert.equal(guard.textProblems({ title: 'As an AI language model' }, []).length, 1);
});

test('guard: a silent black video is caught, a normal one is not', async () => {
  const mk = (name, v, a) => execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', v, '-f', 'lavfi', '-i', a, '-t', '7', '-pix_fmt', 'yuv420p', path.join(root, name)]);
  mk('bad.mp4', 'color=black:s=180x320:r=10', 'anullsrc');
  mk('ok.mp4', 'testsrc=s=180x320:r=10', 'sine=300');
  const bad = await guard.check(path.join(root, 'bad.mp4'), { title: 'x' }, [], '');
  assert.equal(bad.length, 2, bad.join());
  assert.deepEqual(await guard.check(path.join(root, 'ok.mp4'), { title: 'x' }, [], ''), []);
});

test('a post the guard stopped is never scheduled by an automation', () => {
  const a = ap.saveAutomation({ times: ['10:00'], yt: ['A'], auto: true });
  put({ autoId: a.id, at: Date.now() + 1e7, yt: ['A'], problems: ['Almost silent.'] });
  ap.plan(a, get());
  assert.equal(get().status, 'review');
  put({ autoId: a.id, at: Date.now() + 1e7, yt: ['A'], problems: [] });
  ap.plan(a, get());
  assert.equal(get().status, 'scheduled');
});

test('an old extension gets nothing (it lost captions), a new one does', () => {
  put({ status: 'handoff', handoffAt: Date.now(), ext: ['@x'], extAuto: true, at: Date.now() });
  assert.equal(ap.extNext({ account: '@x' }).id, null);
  assert.equal(ap.extNext({ account: '@x', version: '1.1' }).id, null);
  const list = control.problems({ posts: ap.posts(), automations: [], seen: ap.seen(), disk: 1e12, voice: null });
  assert.match(list[0].text, /Reload the extension/);
  assert.equal(ap.extNext({ account: '@x', version: '1.2' }).id, ID);
});

test('problems: silent Chrome, full disk, closed VoiceStudio; nothing when all is well', () => {
  const now = Date.now(), p = { id: '1', status: 'scheduled', at: now + 1000, extAuto: true, ext: ['@x'], results: {} };
  const ids = (x) => control.problems({ posts: [p], automations: [{ on: true }], seen: [], disk: 1e12, voice: { running: true }, now, ...x }).map((y) => y.id);
  assert.deepEqual(ids({}), ['ext-x']);
  assert.deepEqual(ids({ seen: [{ account: 'X', at: now - 1000, old: false }] }), []);
  assert.deepEqual(ids({ seen: [{ account: 'X', at: now - 1000 }], disk: 1e9, voice: { running: false } }), ['disk', 'voice']);
});

test('moving a post needs a future time; cleaning keeps the history', () => {
  put({ status: 'scheduled', at: Date.now() + 1e7 });
  assert.throws(() => ap.move({ id: ID, at: 5 }), /future/);
  const at = Date.now() + 5e7;
  assert.equal(ap.move({ id: ID, at }).at, at);
  assert.equal(ap.dropVideo(ID), 0); // not posted yet
  put({ status: 'posted' });
  assert.equal(ap.dropVideo(ID), 1);
  assert.ok(get().videoGone && !fs.existsSync(path.join(DIR, 'video.mp4')));
  assert.throws(() => ap.videoPath(ID), /cleaned/);
});

test('AI automations keep their own ideas, one per line', () => {
  const a = ap.saveAutomation({ times: ['10:00'], yt: ['A'], source: 'ai', niche: 'space', ideas: 'one\n\n two ', made: { tone: 'scary', topic: 'ignored' } });
  assert.deepEqual([a.ideas, a.made.tone, a.made.topic], [['one', 'two'], 'scary', '']);
  assert.deepEqual(ap.saveAutomation({ ...a }).ideas, ['one', 'two']);
  assert.throws(() => ap.saveAutomation({ times: ['10:00'], yt: ['A'], source: 'ai' }), /niche/);
});

test('ideas from the trend radar go first in line, once, and only to AI automations', () => {
  const a = ap.saveAutomation({ times: ['10:00'], yt: ['A'], source: 'ai', niche: 'space', ideas: 'old' });
  ap.addIdea({ id: a.id, idea: ' Mars 2 crash ' });
  ap.addIdea({ id: a.id, idea: 'mars 2 CRASH' });
  assert.deepEqual(ap.automations().find((x) => x.id === a.id).ideas, ['Mars 2 crash', 'old']);
  const clips = ap.saveAutomation({ times: ['10:00'], yt: ['A'] });
  assert.throws(() => ap.addIdea({ id: clips.id, idea: 'x' }), /AI videos/);
  assert.throws(() => ap.addIdea({ id: a.id, idea: '  ' }), /idea/);
});

test('TikTok matching: by words, else by time, never an older video', () => {
  const at = 1e12, v = [{ id: 'old', caption: 'the slowest spaceship ever built', at: at - 9e7 }, { id: 'new', caption: 'video', at: at + 60000 }, { id: 'w', caption: 'the slowest spaceship ever built wow', at: at + 9e5 }];
  assert.equal(results.matchTikTok({ caption: 'The slowest spaceship ever built' }, at, v).id, 'w');
  assert.equal(results.matchTikTok({ caption: 'other words here' }, at, v).id, 'new');
  assert.equal(results.matchTikTok({ caption: 'other' }, at + 9e9, v), null);
});

test('results are grouped, and winners need enough videos', () => {
  const rows = {};
  for (let i = 0; i < 6; i++) results.record(rows, `${ID}|A${i}`, { platform: 'YouTube', views: i * 10, likes: 1, comments: 0 }, 1e12);
  results.record(rows, `${ID}|A0`, { views: 7 }, 1e12 + 1);
  assert.equal(rows[`${ID}|A0`].history.length, 2);
  put({ status: 'posted', postedAt: 1e12, seconds: 30, autoId: 'z', automation: 'Z' });
  fs.writeFileSync(path.join(root, 'posts', 'results.json'), JSON.stringify({ last: 1, rows }));
  const r = results.report(ap.posts());
  assert.deepEqual([r.total.videos, r.total.views, r.lengths[0].name], [6, 157, '20-35 s']);
  assert.ok(results.winners(ap.posts(), 'z').length > 0 && results.winners(ap.posts(), 'none').length === 0);
  const one = results.report(ap.posts(), 'YouTube A3');
  assert.deepEqual([one.rows.length, one.channels.length, one.best[0].views, one.timeline.at(-1).views], [1, 6, 30, 30]);
  assert.equal(r.timeline.at(-1).views, 157); // A0 counts with its newest reading
});

test('timeline: each video counts from its first reading, with its latest number', () => {
  const rows = [{ history: [[0, 5], [3.6e6, 9]] }, { history: [[3.6e6, 2]] }];
  assert.deepEqual(results.timeline(rows).map((p) => p.views), [5, 11]);
});
