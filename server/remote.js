// Phone access: a locked door on 127.0.0.1:5174 (only the door is put on the internet, through a tunnel),
// and Telegram messages with the link and how the work is going. State: <data>/remote.json (key, link, chat).
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { spawn, execFileSync } from 'node:child_process';
import { getSettings } from './settings.js';
import { DATA } from './paths.js';

const FILE = path.join(DATA, 'remote.json');
const read = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; } };
const save = (patch) => { const x = { ...read(), ...patch }; fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(x), { mode: 0o600 }); fs.renameSync(`${FILE}.tmp`, FILE); return x; }; // never half-written
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
export const DOOR = 5174;
const G = (globalThis.growthlabRemote ??= { door: null, tunnel: null, restarts: 0 });

export const key = () => read().key || save({ key: crypto.randomBytes(32).toString('base64url') }).key;
export function same(a, b) { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y); }
// Serveo shows free links a warning page first, which would drop the key; this setting skips it (Serveo removes it again).
export const link = () => { const u = read().url; return u ? `${u}/?key=${key()}${/serveo/.test(u) ? '&serveo-skip-browser-warning=true' : ''}` : null; };
export function newKey() { save({ key: crypto.randomBytes(32).toString('base64url') }); return state(); }
export const state = () => {
  const x = read(), s = getSettings();
  return { on: s.remote === 'on', url: x.url || null, link: link(), fixed: !!(x.url && x.name && x.url.includes(x.name)), register: x.register || null, chat: !!x.chat, telegram: !!s.telegramToken, waiting: !!s.telegramToken && !x.chat };
};

// The form takes a pasted link or key: a phone's home-screen app keeps its own cookies, so it must be unlocked once too.
const LOCKED = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0b0a12"><title>Clipnaut</title>
<body style="margin:0;font:16px system-ui,sans-serif;background:#0b0a12;color:#f4f2fa;display:grid;place-items:center;min-height:100vh;text-align:center">
<div style="padding:24px;max-width:420px"><img src="data:image/svg+xml;base64,${Buffer.from(fs.readFileSync(new URL('../public/logo.svg', import.meta.url))).toString('base64')}" width="84" height="84" alt="">
<h1 style="margin:16px 0 6px">Clipnaut is locked</h1><p style="color:#a9a3bd">Open it with your link (Telegram or Settings → Phone on your PC), or paste the link here.</p>
<form style="display:flex;gap:8px;margin-top:18px" onsubmit="var v=this.k.value,m=/key=([\\w-]+)/.exec(v);location.href='/?key='+encodeURIComponent(m?m[1]:v.trim())+(/serveo/.test(location.host)?'&amp;serveo-skip-browser-warning=true':'');return false">
<input name="k" aria-label="Your link or key" placeholder="Paste your link" autocomplete="off" style="flex:1;min-width:0;padding:12px;border-radius:12px;border:1px solid #2a2638;background:#16141f;color:#fff;font:inherit">
<button style="padding:12px 18px;border:0;border-radius:12px;background:linear-gradient(135deg,#7c3aed,#c026d3);color:#fff;font:600 16px system-ui">Open</button></form></div>`.replace('&amp;', '&');

// ---------- the built site for phones ----------
// The development site is ~200 small files; through a tunnel that is slow, so phones get the built site
// (a few files), made again in the background whenever the sources change. Until it is ready they get the normal one.
const ROOT = fileURLToPath(new URL('..', import.meta.url)), DIST = path.join(ROOT, 'dist');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
const newest = (p) => { try { const s = fs.statSync(p); return s.isDirectory() ? Math.max(0, ...fs.readdirSync(p).map((f) => newest(path.join(p, f)))) : s.mtimeMs; } catch { return 0; } };
function built() {
  if (Date.now() - (G.checked || 0) < 20000) return G.fresh;
  G.checked = Date.now();
  G.fresh = newest(path.join(DIST, 'index.html')) > Math.max(newest(path.join(ROOT, 'src')), newest(path.join(ROOT, 'public')), newest(path.join(ROOT, 'index.html')));
  if (!G.fresh && !G.building && fs.existsSync(path.join(ROOT, 'node_modules', 'vite'))) {
    G.building = true;
    const p = spawn(process.execPath, [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--emptyOutDir', '--logLevel', 'error'], { cwd: ROOT, windowsHide: true, stdio: 'ignore' });
    const done = () => { G.building = false; G.checked = 0; };
    p.on('exit', done); p.on('error', done);
  }
  return G.fresh;
}
const zipped = new Map();
function serveBuilt(req, res, DIST, fresh) {
  if (!['GET', 'HEAD'].includes(req.method) || req.url.startsWith('/api/') || !fresh()) return false;
  let file, stat;
  try { file = path.join(DIST, decodeURIComponent(new URL(req.url, 'http://door').pathname)); } catch { return false; }
  if (file !== DIST && !file.startsWith(DIST + path.sep)) return false;
  stat = fs.statSync(file, { throwIfNoEntry: false });
  if (!stat?.isFile()) {
    if (!/text\/html/.test(req.headers.accept || '')) return false;
    file = path.join(DIST, 'index.html');
    stat = fs.statSync(file, { throwIfNoEntry: false });
    if (!stat) return false;
  }
  const type = TYPES[path.extname(file)] || 'application/octet-stream';
  let body = fs.readFileSync(file);
  const headers = { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache' };
  if (/gzip/.test(req.headers['accept-encoding'] || '') && /text|json|svg|manifest/.test(type)) {
    const z = zipped.get(file);
    body = z?.at === stat.mtimeMs ? z.body : zipped.set(file, { at: stat.mtimeMs, body: zlib.gzipSync(body) }).get(file).body;
    Object.assign(headers, { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' });
  }
  res.writeHead(200, { ...headers, 'Content-Length': body.length });
  res.end(req.method === 'HEAD' ? undefined : body);
  return true;
}

// Every request needs the key: once in the address (then a cookie), so nothing of the real site is reachable without it.
export function door(upstreamPort = 5173, { fast = true, dist = DIST, fresh = built } = {}) {
  return http.createServer((req, res) => {
    const k = key(), u = new URL(req.url, 'http://door'), cookie = /(?:^|;\s*)gl_key=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
    if (u.searchParams.has('key')) {
      if (!same(u.searchParams.get('key'), k)) { res.writeHead(401, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(LOCKED); }
      res.writeHead(302, { Location: '/', 'Set-Cookie': `gl_key=${k}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${60 * 86400}`, 'Cache-Control': 'no-store' });
      return res.end();
    }
    if (!same(cookie, k)) { req.resume(); res.writeHead(401, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(LOCKED); }
    if (fast && serveBuilt(req, res, dist, fresh)) return undefined;
    // To the site the request looks local; the cookie is SameSite=Lax, so other websites cannot send it along with a POST.
    const headers = { ...req.headers, host: `localhost:${upstreamPort}`, cookie: String(req.headers.cookie || '').replace(/(?:^|;\s*)gl_key=[\w-]+/, '') };
    if (headers.origin) headers.origin = `http://localhost:${upstreamPort}`;
    const up = http.request({ host: 'localhost', port: upstreamPort, method: req.method, path: req.url, headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    up.on('error', () => { if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain' }); res.end('Clipnaut is restarting. Try again in a minute.'); });
    req.pipe(up);
    return undefined;
  }).on('upgrade', (req, socket) => socket.destroy()); // no live reloading from outside
}

// ---------- tunnel ----------
// Not Serveo's sign-in page (console.serveo.net), which it prints next to the address.
const URLS = /https:\/\/(?!console\.)[\w.-]+\.(?:lhr\.life|trycloudflare\.com|serveousercontent\.com|serveo\.net)/;
export const findUrl = (text) => URLS.exec(text)?.[0] || null;
const REGISTER = /https:\/\/console\.serveo\.net\/ssh\/keys\?add=[\w%.-]+/;
const has = (cmd) => { try { execFileSync('where', [cmd], { stdio: 'ignore' }); return true; } catch { return false; } };
// Serveo keeps the same address for a key once its owner signs in to Serveo one time (Settings shows the link).
function tunnelKey() {
  const file = path.join(DATA, 'tunnel_key');
  if (!fs.existsSync(file)) try { execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'clipnaut-tunnel', '-f', file], { windowsHide: true, stdio: 'ignore' }); } catch { return null; }
  return file;
}
function startTunnel() {
  const old = read().pid;
  if (old) { try { process.kill(old); } catch { /* already gone */ } } // left from before a restart
  const name = read().name || save({ name: `clipnaut-${crypto.randomBytes(4).toString('hex')}` }).name, id = tunnelKey();
  // Cloudflare when installed; otherwise Windows' own ssh (no account, nothing to install): serveo, which is fast,
  // and localhost.run (slow: about 4 KB a second) when serveo keeps failing.
  const ssh = (host, sub) => ['ssh', ['-T', ...(id && sub ? ['-i', id, '-o', 'IdentitiesOnly=yes'] : []), '-o', 'StrictHostKeyChecking=accept-new', '-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=3', '-o', 'ExitOnForwardFailure=yes', '-R', `${sub && id ? `${name}:` : ''}80:127.0.0.1:${DOOR}`, host]];
  const [cmd, args] = has('cloudflared') ? ['cloudflared', ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${DOOR}`]] : G.restarts % 4 === 3 ? ssh('nokey@localhost.run') : ssh('serveo.net', true);
  const p = spawn(cmd, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }); // Windows' ssh gives no address when its input is closed
  G.tunnel = p;
  save({ pid: p.pid });
  const look = (chunk) => {
    const text = String(chunk), url = findUrl(text), reg = REGISTER.exec(text)?.[0];
    if (reg) save({ register: reg });
    if (!url || url === read().url) return;
    save({ url, ...(url.includes(name) && { register: null }) });
    G.restarts = 0;
    tell(`🔗 Clipnaut is open from your phone:\n${link()}\n\nKeep this link to yourself: it is the key.`);
  };
  p.stdout.on('data', look); p.stderr.on('data', look);
  p.on('error', () => {});
  p.on('exit', () => {
    if (G.tunnel !== p) return;
    G.tunnel = null;
    if (getSettings().remote === 'on') setTimeout(() => getSettings().remote === 'on' && !G.tunnel && startTunnel(), Math.min(300000, 10000 * 2 ** G.restarts++));
  });
}
// After signing in to Serveo: connect again to get the fixed address.
export function reconnect() { if (G.tunnel) { G.restarts = 0; G.tunnel.kill(); } return state(); }

export function apply() {
  const on = getSettings().remote === 'on';
  if (on && !G.door) { G.door = door(); G.door.on('error', (e) => console.error('Phone access:', e.message)); G.door.listen(DOOR, '127.0.0.1'); }
  if (on && !G.tunnel) startTunnel();
  if (!on) {
    if (G.tunnel) { const t = G.tunnel; G.tunnel = null; t.kill(); }
    if (G.door) { G.door.close(); G.door = null; }
    save({ url: null, pid: null });
  }
  return state();
}

// ---------- Telegram ----------
const tg = async (method, body) => {
  const token = getSettings().telegramToken;
  if (!token) throw fail('Add a Telegram bot token first.');
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw fail(r.status === 401 || r.status === 404 ? 'Telegram rejected the bot token. Copy it again from @BotFather.' : `Telegram: ${j.description || r.status}`, 502);
  return j.result;
};
export async function tell(text) {
  const chat = read().chat;
  if (!chat || !getSettings().telegramToken) return false;
  await tg('sendMessage', { chat_id: chat, text: text.slice(0, 4000), disable_web_page_preview: true }).catch((e) => console.error('Telegram:', e.message));
  return true;
}
export const forget = () => { save({ chat: null, offset: 0 }); return state(); };

// Messages to the bot: the first one after the token is saved pairs that chat; after that only it is answered.
let status = async () => 'Clipnaut is running.';
export const setStatus = (fn) => { status = fn; };
async function poll() {
  if (!getSettings().telegramToken || G.polling) return;
  G.polling = true;
  try {
    const x = read();
    for (const u of await tg('getUpdates', { offset: x.offset || 0, timeout: 0, allowed_updates: ['message'] })) {
      save({ offset: u.update_id + 1 });
      const m = u.message, chat = read().chat;
      if (!m?.chat?.id) continue;
      if (!chat && m.chat.type === 'private') {
        save({ chat: m.chat.id });
        await tell(`✅ Connected. Clipnaut will message you here: the phone link, posts that went out, and anything that needs you.\n\nWrite /status any time, or /link for the phone link.${link() ? `\n\n🔗 ${link()}` : ''}`);
      } else if (m.chat.id === chat) {
        await tell(/^\/link/.test(m.text || '') ? (link() ? `🔗 ${link()}` : 'Phone access is off. Turn it on in Clipnaut → Settings.') : await status());
      }
    }
  } catch (e) { if (e.status !== 400) console.error('Telegram:', e.message); } finally { G.polling = false; }
}

if (!process.env.NODE_TEST_CONTEXT) {
  apply();
  clearInterval(G.poller);
  G.poller = setInterval(poll, 15000);
}
