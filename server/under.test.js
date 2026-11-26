import test from 'node:test';
import assert from 'node:assert/strict';
import { underGraph, cleanUnder } from './under.js';
import { frames, wav, KINDS, W, H } from './satisfying.js';

const u = { id: 'x', share: 60, place: 'bottom', volume: 30 };

test('split layout: heights add up, order follows place', () => {
  const g = underGraph(u, 'crop', { mainAudio: true, underAudio: true });
  assert.match(g.video, /crop=1080:1152.*crop=1080:768.*\[m\]\[u\]vstack$/);
  assert.match(underGraph({ ...u, place: 'top' }, 'blur', {}).video, /\[u\]\[m\]vstack$/);
  assert.match(g.audio, /amix/);
});

test('sound is only mixed when asked for and present', () => {
  const a = (o, has) => underGraph({ ...u, ...o }, 'crop', has).audio;
  assert.ok(!/amix|\[1:a\]/.test(a({ volume: 0 }, { mainAudio: true, underAudio: true })));
  assert.ok(!/\[1:a\]/.test(a({}, { mainAudio: true, underAudio: false })));
  assert.match(a({}, { mainAudio: false, underAudio: true }), /^\[1:a\].*\[a\]$/);
  assert.equal(a({ volume: 0 }, { mainAudio: false, underAudio: true }), '');
});

test('no second video chosen, or one that does not exist', () => {
  assert.equal(cleanUnder({ id: '' }), null);
  assert.throws(() => cleanUnder({ id: 'nope' }));
});

test('every generated scene moves, is colorful and makes sound', () => {
  for (const kind of Object.keys(KINDS)) {
    const sounds = [];
    let first, n = 0, changed = 0, bright = 0;
    for (const px of frames(kind, 7, 4, sounds)) {
      n++;
      if (n === 30) first = px.slice();
      if (n === 120) for (let i = 0; i < px.length; i += 3) { if (Math.abs(px[i] - first[i]) > 30) changed++; if (Math.max(px[i], px[i + 1], px[i + 2]) > 120) bright++; }
    }
    assert.equal(n, 120);
    assert.ok(changed > 300 && bright > W * H * 0.005, `${kind} ${changed} ${bright}`);
    assert.ok(sounds.length > 2, `${kind} sounds ${sounds.length}`);
    assert.equal(wav(sounds, 4).length, 44 + 4 * 44100 * 2);
  }
});
