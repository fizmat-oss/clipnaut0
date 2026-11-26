import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cn-radar-'));
process.env.CLIPNAUT_HOME = root;
const { candidates, ideas } = await import('./radar.js');
const { cached } = await import('./cache.js');
test.after(() => fs.rmSync(root, { recursive: true, force: true }));

test('trend radar: the ideas of the day come from the cache as a promise, so automations can wait for them', async () => {
  const day = { niche: 'space', ideas: [{ topic: 'Mars 2 crash' }], top: [] };
  await cached(`radar:${new Date().toISOString().slice(0, 10)}:space`, () => day);
  const p = ideas(' Space ');
  assert.ok(p instanceof Promise);
  assert.deepEqual(await p, day);
  await assert.rejects(ideas(' '), /niche/);
});

const art = (title, extra) => ({ titles: { normalized: title }, description: `about ${title}`, extract: `${title} is a thing.`, content_urls: { desktop: { page: `https://en.wikipedia.org/wiki/${title}` } }, ...extra });

test('trend radar: Wikipedia feeds become one list, trending first, without lists or repeats', () => {
  const today = { mostread: { articles: [art('Main Page', { views: 9e6 }), art('Neptune', { views: 120000 }), art('Deaths in 2026', { views: 1e5 }), art('List of comets', { views: 5e4 })] },
    news: [{ story: '<!--Nov 26--><b>A probe</b> lands on <a href="./Europa">Europa</a>.', links: [art('Europa (moon)')] }] };
  const yesterday = { mostread: { articles: [art('Neptune', { views: 99 }), art('Riemann hypothesis', { views: 102084 })] } };
  const events = [{ text: 'Mars 2 reaches Mars.', year: 1971, pages: [art('Mars 2')] }, { text: 'No page here.', year: 1900, pages: [] }];
  const list = candidates([today, yesterday, null], events);
  assert.deepEqual(list.map((c) => [c.kind, c.title]), [['trending', 'Neptune'], ['trending', 'Riemann hypothesis'], ['news', 'Europa (moon)'], ['on this day', 'Mars 2']]);
  assert.equal(list[0].views, 120000); // the first reading wins
  assert.equal(list[2].about, 'A probe lands on Europa.');
  assert.equal(list[3].year, 1971);
  assert.equal(list[3].url, 'https://en.wikipedia.org/wiki/Mars 2');
  assert.deepEqual(candidates([], []), []);
});
