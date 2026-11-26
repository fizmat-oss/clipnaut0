import test from 'node:test';
import assert from 'node:assert/strict';
import { makeLines, sentenceEnds, windows, tidy, loudestMoments, findFacecam, checkLink, loudZ } from './peakcut.js';

const say = (text, at = 0) => text.split(' ').map((word, i) => ({ word, start: at + i * 0.5, end: at + i * 0.5 + 0.4 }));

test('lines break at sentence ends and loud seconds are marked', () => {
  const words = say('One two three four. Five six seven eight.');
  const db = [...Array(60).fill(-30)]; db[3] = -5;
  const lines = makeLines(words, loudZ(db));
  assert.deepEqual(lines.map((l) => [l.text, l.loud]), [['One two three four.', false], ['Five six seven eight.', true]]);
  assert.deepEqual(sentenceEnds(words), [1.9, 3.9]);
});

test('long videos are read in overlapping windows', () => {
  assert.deepEqual(windows(600), [[0, 600]]);
  assert.deepEqual(windows(1800), [[0, 900], [840, 1740], [1680, 1800]]);
});

test('tidy clamps scores and strips links and handles', () => {
  const c = tidy({ title: 'Go to evil.com now @me', score: 900, reason: 'x', hook: 'wow', category: 'nope', hashtags: ['#a b', ''] });
  assert.deepEqual([c.title, c.score, c.hook, c.category, c.hashtags], ['Go to now', 100, 'WOW', 'other', ['ab']]);
});

test('loudness fallback picks separate stretches with speech', () => {
  const db = Array(120).fill(-40); db[20] = -5; db[90] = -6;
  const p = loudestMoments(db, say('a b c d', 15).concat(say('e f', 88)), 2, { minLen: 10, maxLen: 20, duration: 120 });
  assert.equal(p.length, 2);
  assert.ok(p[0].start <= 20 && p[0].end >= 20 && p[1].start <= 90);
});

test('facecam: finds the still box over a moving game, and nothing when there is none', () => {
  const W = 320, H = 180;
  const make = (cam) => Array.from({ length: 12 }, (_, k) => {
    const f = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      f[y * W + x] = cam && x < 96 && y < 60 ? 190 + ((x * 3 + y) % 5) : Math.round(90 + 60 * Math.sin((x + k * 37) / 23 + k) * Math.cos((y + k * 19) / 17));
    }
    return f;
  });
  const b = findFacecam(make(true));
  assert.ok(b && Math.abs(b[2] - 0.3) < 0.02 && Math.abs(b[3] - 1 / 3) < 0.03, JSON.stringify(b));
  assert.equal(findFacecam(make(false)), null);
});

test('only https links to known video sites are accepted', () => {
  assert.equal(checkLink(' https://youtu.be/abc '), 'https://youtu.be/abc');
  for (const bad of ['http://youtube.com/x', 'https://youtube.com.evil.io/x', 'file:///etc', 'https://127.0.0.1/', '--exec x', '']) assert.throws(() => checkLink(bad));
});
