import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreKeyword, relatedKeywords } from './score.js';

const now = Date.parse('2026-11-22T00:00:00Z');
const vid = (title, views, subscribers, daysAgo, tags = []) =>
  ({ title, views, subscribers, tags, publishedAt: new Date(now - daysAgo * 86400000).toISOString() });

test('empty results score zero', () => {
  assert.deepEqual(scoreKeyword('x', []), { volume: 0, competition: 0, overall: 0, estimated_monthly_search: 0, momentum: 0 });
});

test('big channels targeting the term are more competitive than small ones', () => {
  const hard = Array.from({ length: 10 }, () => vid('minecraft speedrun', 5e6, 2e7, 30));
  const easy = Array.from({ length: 10 }, () => vid('my random vlog', 800, 300, 30));
  const h = scoreKeyword('minecraft speedrun', hard, now), e = scoreKeyword('minecraft speedrun', easy, now);
  assert.ok(h.competition > e.competition);
  assert.ok(h.volume > e.volume);
  for (const s of [h, e]) for (const k of ['volume', 'competition', 'overall']) assert.ok(s[k] >= 0 && s[k] <= 100);
});

test('related keywords count tags once per video and skip the term', () => {
  const r = relatedKeywords('cats', [vid('a', 1, 1, 1, ['Cats', 'funny', 'funny']), vid('b', 1, 1, 1, ['funny', 'kitten'])]);
  assert.deepEqual(r, [{ term: 'funny', count: 2 }, { term: 'kitten', count: 1 }]);
});
