import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanBanner, bannerGraph } from './banners.js';

const clip = { duration: 10, width: 1080, height: 1920, fps: 30, audio: true };

test('cleanBanner clamps and rejects unsafe values', () => {
  const b = cleanBanner({ chromaColor: 'red;x', size: 900, mode: 'evil', text: { font: "a'b" }, seconds: 'NaN' });
  assert.deepEqual([b.chromaColor, b.size, b.mode, b.text.font, b.seconds], ['#00ff00', 100, 'overlay', 'Arial Black', 3]);
});

test('clip length per mode: overlay keeps it, pause adds the banner, end cuts the rest', () => {
  const len = (mode, at = 50) => bannerGraph(cleanBanner({ mode, at, seconds: 3 }), clip, { audio: false }).length;
  assert.deepEqual([len('overlay'), len('pause'), len('end')], [10, 13, 8]);
  assert.deepEqual([len('overlay', 100), len('pause', 100), len('pause', 0)], [10, 13, 13]);
  assert.equal(bannerGraph(cleanBanner({ seconds: 30 }), clip, {}).length, 10);
});

test('green screen, dimming and banner sound are only added when asked for', () => {
  const g = (s, m = {}) => bannerGraph(cleanBanner(s), clip, m).graph;
  assert.ok(!/chromakey|drawbox|amix/.test(g({})));
  assert.match(g({ chroma: true, dim: 40 }), /drawbox=c=black@0\.4.*chromakey=0x00ff00/);
  assert.match(g({}, { audio: true }), /amix/);
  assert.ok(!/amix/.test(g({ volume: 0 }, { audio: true })));
});
