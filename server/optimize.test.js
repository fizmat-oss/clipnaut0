import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanEdit, tagLength } from './optimize.js';
import { seconds } from './youtube.js';
import { forecast } from '../src/forecast.js';

test('cleanEdit enforces YouTube limits', () => {
  assert.deepEqual(cleanEdit({ title: ' Hi ', description: 'd', tags: ['a', 'a', '<b>', ''] }), { title: 'Hi', description: 'd', tags: ['a', 'b'] });
  assert.throws(() => cleanEdit({ title: '' }));
  assert.throws(() => cleanEdit({ title: 'x'.repeat(101) }));
  assert.throws(() => cleanEdit({ title: 'ok', description: 'я'.repeat(2501) }));
  assert.throws(() => cleanEdit({ title: 'ok', tags: Array.from({ length: 60 }, (_, i) => `long tag ${i}`) }));
  assert.equal(tagLength(['a b', 'c']), 7);
});

test('seconds parses YouTube durations', () => {
  assert.deepEqual(['PT59S', 'PT1H2M3S', 'P1DT1S', undefined].map(seconds), [59, 3723, 86401, 0]);
});

test('forecast uses other videos of the same kind and needs at least 3', () => {
  const old = new Date(Date.now() - 30 * 86400000).toISOString();
  const v = (id, views, seconds = 30) => ({ id, views, seconds, publishedAt: old });
  const f = forecast(v('me', 0), [v('me', 0), v('a', 100), v('b', 200), v('c', 300), v('long', 99999, 900)]);
  assert.equal(f.based, 3);
  assert.equal(f.points.at(-1).mid, 200);
  assert.ok(f.points.at(-1).low < 200 && f.points.at(-1).high > 200);
  assert.equal(forecast(v('me', 0), [v('a', 100)]), null);
});
