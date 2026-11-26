import test from 'node:test';
import assert from 'node:assert/strict';
import { related, cleanMade, splitScript, sceneTimes, pickNasa, tidyScript, sceneFilter } from './studio.js';

test('studio settings are limited, and a voice pack id is kept', () => {
  const m = cleanMade({ topic: '  a  b ', seconds: 999, tone: 'x', look: 'anime', voice: 'pack:ab-1', pictures: 'evil' });
  assert.deepEqual([m.topic, m.seconds, m.tone, m.look, m.voice, m.pictures], ['a b', 120, 'curious', 'anime', 'pack:ab-1', 'ai']);
  assert.equal(cleanMade({ voice: 'pack:../x' }).voice, 'deep');
});

test('a script is cut at sentences; short ones join, long ones split, nothing is lost', () => {
  const text = 'Stop. Look up now! The sky you see tonight is already gone, and that is the strange truth about every single star that you have ever seen. Really?';
  const s = splitScript(text);
  assert.equal(s.join(' '), text);
  assert.equal(s[0], 'Stop. Look up now!');
  assert.ok(s.every((x) => x.split(' ').length <= 20));
});

test('scenes follow the voice without gaps', () => {
  const words = ['a', 'b', 'c', 'd'].map((word, i) => ({ word, start: i + 0.5, end: i + 1 }));
  assert.deepEqual(sceneTimes(['a b', 'c d'], words, 5), [{ start: 0, end: 2.5 }, { start: 2.5, end: 5 }]);
});

test('NASA: big, unused, uncopyrighted photos from the NASA host only', () => {
  const it = (id, x = {}, l = {}) => ({ data: [{ nasa_id: id, center: 'JPL', title: 'Neptune Rings', description: '', ...x }], links: [{ href: `https://images-assets.nasa.gov/${id} a.jpg`, render: 'image', width: 1500, height: 1200, size: 1, ...l }] });
  const items = [it('c', { description: 'Copyright Someone' }), it('s', {}, { width: 300 }), it('h', {}, { href: 'https://evil.com/a.jpg' }), it('u'), it('people', { center: 'KSC' }), it('other', { title: 'Saturn' }), it('ok')];
  assert.deepEqual(pickNasa(items, new Set(['u']), 'Neptune planet'), { id: 'ok', url: 'https://images-assets.nasa.gov/ok%20a.jpg' });
  assert.equal(pickNasa([], new Set(), 'Neptune'), null);
  assert.equal(pickNasa(items, new Set(), ''), null);
});

test('only Wikipedia pages about the topic are used', () => {
  assert.ok(related('Rings of Saturn', "The real reason Saturn's rings are disappearing"));
  assert.ok(!related('Real Sound: Kaze no Regret', "The real reason Saturn's rings are disappearing"));
  assert.ok(related('Olympus Mons', 'Olympus Mons, the tallest volcano'));
});

test('an empty script is refused, and every move ends at full size', () => {
  assert.throws(() => tidyScript({ title: 't', hook: '', hashtags: [], highlight_words: [], scenes: [{ say: ' ', show: '', search: '' }] }), /no script/);
  for (const i of [0, 1, 2]) assert.match(sceneFilter(i, 3), /1080[x:]1920/);
});
