import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreTitle } from './titleScore.js';

test('a punchy, readable title beats a dull long one', () => {
  const good = scoreTitle('7 Secret Minecraft Tricks You Never Knew');
  const bad = scoreTitle('an extraordinarily comprehensive investigation regarding the characteristics of contemporary minecraft gameplay mechanics');
  assert.ok(good.overall > bad.overall);
  assert.equal(good.length, 100);
  assert.ok(good.emotion > bad.emotion);
  assert.ok(good.reading_age > bad.reading_age);
});

test('shouting and punctuation spam hurt clarity', () => {
  assert.ok(scoreTitle('THIS IS SO CRAZY!!!').clarity < scoreTitle('This is so crazy').clarity);
});

test('empty title scores zero and all scores stay in range', () => {
  assert.equal(scoreTitle('').overall, 0);
  const s = scoreTitle('Why?');
  for (const k of ['overall', 'emotion', 'clarity', 'reading_age', 'length']) assert.ok(s[k] >= 0 && s[k] <= 100);
});
