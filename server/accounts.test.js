import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-'));
process.env.GROWTHLAB_SETTINGS = path.join(dir, 'settings.json');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
fs.writeFileSync(process.env.GROWTHLAB_SETTINGS, JSON.stringify({ googleClientId: 'id', googleClientSecret: 'secret', googleRefreshToken: 'old', youtubeChannel: { id: 'A', title: 'First' } }));
const { getSettings, publicSettings, saveSettings } = await import('./settings.js');
const auth = await import('./youtubeAuth.js');

test('an old single connection keeps working, and saving other settings does not change it', () => {
  saveSettings({ myChannel: '@x' });
  assert.deepEqual([getSettings().youtubeChannel.id, getSettings().googleRefreshToken], ['A', 'old']);
});

test('channels can be added, switched, replaced and removed, and tokens never reach the browser', () => {
  auth.addAccount({ id: 'B', title: 'Second', refreshToken: 'b1' });
  assert.deepEqual([getSettings().youtubeAccounts.map((a) => a.id), getSettings().youtubeChannel.id], [['A', 'B'], 'B']);
  auth.useAccount('A');
  auth.addAccount({ id: 'B', title: 'Second', refreshToken: 'b2' });
  auth.useAccount('A');
  assert.deepEqual([getSettings().youtubeAccounts.length, getSettings().googleRefreshToken], [2, 'old']);
  assert.ok(!/old|b2|refresh/i.test(JSON.stringify(publicSettings())));
  auth.disconnect('A');
  assert.deepEqual([getSettings().youtubeChannel.id, getSettings().googleRefreshToken], ['B', 'b2']);
  assert.throws(() => auth.useAccount('A'));
  auth.disconnect('B');
  assert.equal(getSettings().youtubeChannel, null);
});

test('each channel gets its own access token', async () => {
  auth.addAccount({ id: 'A', title: 'First', refreshToken: 'ra' });
  auth.addAccount({ id: 'B', title: 'Second', refreshToken: 'rb' });
  const real = globalThis.fetch;
  globalThis.fetch = async (u, o) => new Response(JSON.stringify({ access_token: `t-${o.body.get('refresh_token')}`, expires_in: 3600 }));
  try {
    assert.deepEqual([await auth.accessToken('A'), await auth.accessToken('B'), await auth.accessToken()], ['t-ra', 't-rb', 't-rb']);
    await assert.rejects(auth.accessToken('C'), /not connected/);
  } finally { globalThis.fetch = real; }
});
