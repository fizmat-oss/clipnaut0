import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-remote-'));
process.env.CLIPNAUT_HOME = path.join(home, 'data'); // the key file must not touch the real one
const remote = await import('./remote.js');
test.after(() => fs.rmSync(home, { recursive: true, force: true }));

const listen = (s) => new Promise((ok) => s.listen(0, '127.0.0.1', () => ok(s.address().port)));
const get = (port, p, headers = {}, method = 'GET') => new Promise((ok, no) => http.request({ host: '127.0.0.1', port, path: p, headers, method }, (r) => { let b = ''; r.on('data', (c) => { b += c; }); r.on('end', () => ok({ status: r.statusCode, headers: r.headers, body: b })); }).on('error', no).end());

test('the door lets nothing through without the key, and passes everything with it', async () => {
  const seen = [];
  const site = http.createServer((req, res) => { seen.push({ url: req.url, host: req.headers.host, origin: req.headers.origin, cookie: req.headers.cookie }); res.end('site'); });
  const sitePort = await listen(site), door = remote.door(sitePort, { fast: false }), port = await listen(door), k = remote.key();
  try {
    for (const p of ['/', '/api/settings', '/@fs/C:/Users/x/.vidiq-clone/settings.json', '/?key=wrong']) assert.equal((await get(port, p)).status, 401);
    assert.equal((await get(port, '/api/settings', { cookie: 'gl_key=nope' })).status, 401);
    assert.equal(seen.length, 0);
    const open = await get(port, `/?key=${k}`);
    assert.equal(open.status, 302);
    assert.match(open.headers['set-cookie'][0], /HttpOnly; Secure; SameSite=Lax/);
    const r = await get(port, '/api/x?a=1', { cookie: `gl_key=${k}; other=1`, origin: 'https://abc.lhr.life' }, 'POST');
    assert.deepEqual([r.status, r.body], [200, 'site']);
    assert.deepEqual(seen[0], { url: '/api/x?a=1', host: `localhost:${sitePort}`, origin: `http://localhost:${sitePort}`, cookie: '; other=1' });
  } finally { door.close(); site.close(); }
});

test('keys compare safely, a new key locks old links, and tunnel addresses are found', () => {
  assert.ok(remote.same('abc', 'abc') && !remote.same('abc', 'abd') && !remote.same('', '') && !remote.same('a', 'ab'));
  const k = remote.key();
  remote.newKey();
  assert.notEqual(remote.key(), k);
  assert.equal(remote.findUrl('blah f12a.app.lhr.life tunneled with tls termination, https://f12a44.app.lhr.life\n'), 'https://f12a44.app.lhr.life');
  assert.equal(remote.findUrl('INF |  https://some-words-here.trycloudflare.com  |'), 'https://some-words-here.trycloudflare.com');
  assert.equal(remote.findUrl('Forwarding HTTP traffic from https://3f2a1b.serveousercontent.com\n'), 'https://3f2a1b.serveousercontent.com');
  assert.equal(remote.findUrl('https://evil.com'), null);
  assert.equal(remote.findUrl('register at https://console.serveo.net/ssh/keys?add=SHA256%3Ax\nForwarding HTTP traffic from https://ab12.serveousercontent.com'), 'https://ab12.serveousercontent.com');
  assert.equal(remote.findUrl('https://console.serveo.net/ssh/keys?add=x'), null);
});

test('phones get the built site: only files inside it, the page for unknown addresses, never the key file', async () => {
  const dist = path.join(home, 'dist');
  fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.html'), '<p>built</p>');
  fs.writeFileSync(path.join(dist, 'assets', 'a.js'), 'x'.repeat(5000));
  fs.writeFileSync(path.join(home, 'secret.txt'), 'TOPSECRET');
  const site = http.createServer((req, res) => res.end(`dev ${req.url}`));
  const sitePort = await listen(site), door = remote.door(sitePort, { dist, fresh: () => true }), port = await listen(door), c = { cookie: `gl_key=${remote.key()}` };
  try {
    const js = await get(port, '/assets/a.js', { ...c, 'accept-encoding': 'gzip' });
    assert.deepEqual([js.status, js.headers['content-encoding'], js.headers['cache-control']], [200, 'gzip', 'public, max-age=31536000, immutable']);
    assert.equal((await get(port, '/', { ...c, accept: 'text/html' })).body, '<p>built</p>');
    assert.equal((await get(port, '/calendar', { ...c, accept: 'text/html' })).body, '<p>built</p>');
    for (const p of ['/../secret.txt', '/%2e%2e/secret.txt', '/..%5csecret.txt', '/assets/..%2f..%2fsecret.txt']) assert.ok(!(await get(port, p, c)).body.includes('TOPSECRET'), p);
    assert.equal((await get(port, '/api/x', c)).body, 'dev /api/x');
    assert.equal((await get(port, '/assets/a.js')).status, 401);
  } finally { door.close(); site.close(); }
});
