import test from 'node:test';
import assert from 'node:assert/strict';
import { alignWords } from './align.js';
import { cleanFx, pieces, remap, cutGraph } from './effects.js';
import { compose, MOODS, wav } from './musicMaker.js';

test('alignWords keeps heard times, and gives misheard words the gap between', () => {
  const heard = [{ word: 'Neptune', start: 0, end: 0.5 }, { word: 'reigns', start: 0.5, end: 0.9 }, { word: 'diamonds.', start: 1, end: 1.6 }];
  assert.deepEqual(alignWords('Neptune rains diamonds', heard, 0, 2).map((w) => [w.word, w.start, w.end]), [['Neptune', 0, 0.5], ['rains', 0.5, 1], ['diamonds', 1, 1.6]]);
  const all = alignWords('one two three four', [], 0, 4);
  assert.ok(all[0].start === 0 && Math.abs(all[3].end - 4) < 1e-9 && all.every((w, i) => !i || w.start >= all[i - 1].end - 1e-9));
  assert.deepEqual(alignWords('', heard, 0, 1), []);
});

test('pauses are cut, and words land where they are heard', () => {
  const words = [{ word: 'a', start: 1, end: 1.5 }, { word: 'b.', start: 3.5, end: 4 }];
  const parts = pieces(words, 6, cleanFx({ pauses: true }));
  assert.deepEqual(parts.map((p) => [+p.a.toFixed(2), +p.b.toFixed(2)]), [[0.9, 1.62], [3.4, 4.3]]);
  const w = remap(words, parts);
  assert.ok(Math.abs(w[0].start - 0.1) < 1e-9 && Math.abs(w[1].start - 0.82) < 1e-9);
  assert.ok(Math.abs(remap(words, parts, 1.25)[1].start - 0.82 / 1.25) < 1e-9);
  assert.equal(pieces(words, 6, cleanFx({})).length, 1);
});

test('zooms alternate at sentence ends, and the graph has one join', () => {
  const words = Array.from({ length: 12 }, (_, i) => ({ word: i % 3 === 2 ? 'x.' : 'x', start: i, end: i + 0.9 }));
  const parts = pieces(words, 12, cleanFx({ zoom: true }));
  assert.deepEqual(parts.map((p) => p.zoom), [false, true, false, true]);
  const g = cutGraph(parts, 1.1, { audio: true, width: 1921, height: 1080 });
  assert.match(g, /concat=n=4:v=1:a=1/); assert.match(g, /scale=1920:1080/); assert.match(g, /atempo=1.1/);
});

test('effect settings are limited', () => {
  assert.deepEqual(cleanFx({ speed: 9, musicVolume: -3, barColor: 'red', music: 'nope' }), { pauses: false, zoom: false, speed: 1.5, bar: false, barColor: '#ffe600', music: '', musicVolume: 1 });
});

test('every kind of music is audible, not distorted, and loops without a jump', () => {
  for (const mood of Object.keys(MOODS)) {
    const [l, r] = compose(mood, 5);
    const rms = Math.sqrt(l.reduce((s, x) => s + x * x, 0) / l.length), peak = l.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    assert.ok(rms > 0.02 && peak < 2.5 && l.every(Number.isFinite) && r.length === l.length, `${mood} rms ${rms} peak ${peak}`);
    assert.ok(Math.abs(l[0] - l.at(-1)) < 0.3, `${mood} seam`);
  }
  assert.equal(wav([new Float32Array(10), new Float32Array(10)]).length, 84);
});
