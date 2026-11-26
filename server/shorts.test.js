import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAss, snapClips, cleanStyle, cutPoints, fillUntimed } from './shorts.js';

const words = 'This is the {secret}. Nobody tells you'.split(' ').map((word, i) => ({ word, start: i, end: i + 0.8 }));

test('buildAss groups words, highlights the spoken one, and escapes braces', () => {
  const ass = buildAss(words, { wordsPerLine: 3, highlight: '#ff0000', uppercase: true, animation: 'highlight' }, { w: 1080, h: 1920 });
  const lines = ass.split('\n').filter((l) => l.startsWith('Dialogue'));
  assert.equal(lines.length, words.length); // one event per word
  assert.match(lines[0], /^Dialogue: 0,0:00:00.00,0:00:01.00,Main,,0,0,0,,\{\\c&H000000FF&?[^}]*\}THIS\{/);
  assert.ok(lines[3].includes('SECRET.') && !ass.includes('{SECRET'), 'braces in words are removed');
  // "SECRET." ends a sentence, so "NOBODY" starts a new line
  assert.ok(lines[4].includes('NOBODY') && !lines[4].includes('SECRET'));
});

test('fillUntimed restores numbers the aligner left out', () => {
  const seg = [{ start: 0, end: 4, text: 'I lost 10,000 subs 5' }];
  const timed = [['I', 0, 0.5], ['lost', 0.5, 1], ['subs', 2, 3]].map(([word, start, end]) => ({ word, start, end }));
  assert.deepEqual(fillUntimed(seg, timed).map((w) => [w.word, w.start, w.end]),
    [['I', 0, 0.5], ['lost', 0.5, 1], ['10,000', 1, 2], ['subs', 2, 3], ['5', 3, 4]]);
  assert.equal(fillUntimed(seg, []).length, 5);
});

test('cutPoints splits long audio at quiet seconds', () => {
  assert.deepEqual(cutPoints(Array(70).fill(-20)), [0, null]);
  const db = Array(130).fill(-20); db[58] = -60;
  assert.deepEqual(cutPoints(db), [0, 58, null]);
});

test('cleanStyle rejects unsafe values', () => {
  const s = cleanStyle({ font: 'Arial\n[Events]', color: 'red', size: 9999 });
  assert.equal(s.font, 'Arial Black');
  assert.equal(s.color, '#ffffff');
  assert.equal(s.size, 200);
});

test('snapClips snaps to words, drops overlaps and keeps best first', () => {
  const w = Array.from({ length: 100 }, (_, i) => ({ word: 'w', start: i, end: i + 0.9 }));
  const out = snapClips([
    { start: 10.3, end: 30.2, title: 'a', score: 50, reason: '' },
    { start: 20, end: 40, title: 'overlaps a, better', score: 90, reason: '' },
    { start: 60, end: 62, title: 'too short', score: 99, reason: '' },
  ], [], w, { duration: 100, minLen: 15, maxLen: 30 });
  assert.deepEqual(out.map((c) => c.title), ['overlaps a, better']);
  assert.equal(out[0].start, 20 - 0.15);
  assert.ok(Math.abs(out[0].end - 39.98) < 0.01); // a breath, but not into the next word
});

test('snapClips grows picks that are too short by whole sentences', () => {
  const seg = [0, 5, 10, 15, 20].map((start) => ({ start, end: start + 4.5, text: 'a' }));
  const w = seg.map((s) => ({ word: 'a', start: s.start, end: s.end }));
  const pick = (start, end) => snapClips([{ start, end, title: '', score: 1, reason: '' }], seg, w, { duration: 25, minLen: 12, maxLen: 18 })
    .map((c) => [Math.round(c.start), Math.round(c.end)])[0];
  assert.deepEqual(pick(5, 9.5), [5, 20]);
  assert.deepEqual(pick(20, 24.5), [10, 25]);
  assert.deepEqual(pick(0, 24.5), [0, 15]);
});
