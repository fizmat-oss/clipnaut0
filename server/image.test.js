import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-img-'));
process.env.GROWTHLAB_SETTINGS = path.join(dir, 'settings.json');
const set = (x) => fs.writeFileSync(process.env.GROWTHLAB_SETTINGS, JSON.stringify({ cloudflareToken: 't', cloudflareAccount: 'a'.repeat(32), openaiApiKey: 'nvapi-x', ...x }));
const { imageBytes } = await import('./image.js');
const real = globalThis.fetch;
test.after(() => { globalThis.fetch = real; fs.rmSync(dir, { recursive: true, force: true }); });

const b64 = Buffer.from([0xff, 0xd8]).toString('base64');
let seen, cf;
globalThis.fetch = async (url, o) => {
  seen.push(/flux-2-klein-(9b|4b)/.exec(url)?.[0] || new URL(url).host);
  if (!url.includes('cloudflare')) return Response.json({ artifacts: [{ base64: b64, finishReason: 'SUCCESS' }] });
  seen.size = `${o.body.get('width')}x${o.body.get('height')}`;
  return cf(url);
};
const make = (p, w, h) => { seen = []; return imageBytes(p, 1, w, h); };

test('Cloudflare is used first, and tall videos get tall pictures', async () => {
  set(); cf = () => Response.json({ result: { image: b64 } });
  assert.equal((await make('one', 768, 1344)).type, 'image/jpeg');
  assert.deepEqual([[...seen], seen.size], [['flux-2-klein-9b'], '768x1344']);
});

test('when the free amount is used up, NVIDIA takes over', async () => {
  cf = () => Response.json({ errors: [{ message: 'quota' }] }, { status: 429 });
  await make('two');
  assert.deepEqual([...seen], ['flux-2-klein-9b', 'flux-2-klein-4b', 'ai.api.nvidia.com']);
});

test('a wrong token or Account ID is reported, not hidden', async () => {
  cf = () => Response.json({}, { status: 401 });
  await assert.rejects(make('three'), /rejected/);
  set({ cloudflareAccount: '../x' });
  await assert.rejects(make('four'), /32/);
  assert.equal(seen.length, 0);
});
