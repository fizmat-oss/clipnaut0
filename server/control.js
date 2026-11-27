// Control room: is everything running, what needs the user, how much space is left. Also Windows alerts, keeping the PC awake and starting with Windows.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { getSettings } from './settings.js';
import { run } from './ffmpeg.js';
import * as autopost from './autopost.js';
import * as shorts from './shorts.js';
import * as voices from './voices.js';
import * as remote from './remote.js';
import * as results from './results.js';
import { DATA } from './paths.js';

const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const free = () => { try { const s = fs.statfsSync(DATA); return s.bavail * s.bsize; } catch { return null; } };
export const GB = 1e9;
const plain = (n) => String(n || '').replace(/^@/, '').toLowerCase();

// Everything that needs the user, worst first. Pure, so it can be tested.
export function problems({ posts, automations, seen, disk, voice, tools, started = 0, now = Date.now() }) {
  const out = [], add = (id, level, text, link) => out.push({ id, level, text, link });
  if (tools && !tools.ffmpeg) add('tool-ffmpeg', 'bad', 'FFmpeg is not installed, so no video can be made. In PowerShell run: winget install Gyan.FFmpeg, then restart Clipnaut.', null);
  if (tools && !tools.ytdlp) add('tool-ytdlp', 'bad', 'yt-dlp is not installed: links, clips from YouTube and TikTok numbers need it. In PowerShell run: winget install yt-dlp.yt-dlp, then restart Clipnaut.', null);
  for (const p of posts.filter((x) => x.status === 'error')) add(`post-${p.id}`, 'bad', `"${p.title || p.name}": ${Object.values(p.errors || {})[0] || p.error}`, '#/autopost');
  for (const a of automations.filter((x) => x.on && x.error)) add(`auto-${a.id}-${a.error}`, 'bad', `Automation "${a.name}": ${a.error}`, '#/autopost');
  // Accounts whose posts the extension must send within a day.
  const need = new Map();
  for (const p of posts) if (p.extAuto && ['scheduled', 'handoff'].includes(p.status) && p.at < now + 24 * 3600000) for (const n of p.ext || []) if (!p.results?.[`ext:${n}`]) need.set(plain(n), n);
  for (const [k, name] of need) {
    const s = seen.find((x) => plain(x.account) === k);
    if (!s && now - started < 3 * 60000) continue; // just started: give Chrome time to answer
    if (!s || now - s.at > 4 * 60000) add(`ext-${k}`, 'bad', `Chrome for TikTok ${name} is not answering. Open its Chrome profile and check the extension is on.`, '#/settings');
    else if (s.old) add(`extold-${k}`, 'bad', `Reload the extension for ${name}: open chrome://extensions in that profile and press the reload arrow. Until then nothing is posted there, because the old copy loses the caption.`, '#/settings');
  }
  if (disk != null && disk < 5 * GB) add('disk', 'bad', `Only ${(disk / GB).toFixed(1)} GB left on the disk.`, '#/storage');
  const makes = automations.some((x) => x.on);
  if (makes && voice && !voice.running) add('voice', 'bad', 'VoiceStudio is closed. Clips and AI videos need it.', null);
  const waiting = posts.filter((x) => x.status === 'review').length;
  if (waiting) add(`review-${waiting}`, 'ok', `${waiting} post${waiting > 1 ? 's wait' : ' waits'} for you.`, '#/autopost');
  return out;
}

export async function status() {
  const posts = autopost.posts(), automations = autopost.list().automations, now = Date.now(), seen = autopost.seen(), disk = free();
  const voice = await voices.status().catch(() => ({ running: false }));
  const job = shorts.list().find((j) => !['done', 'error'].includes(j.status));
  const s = getSettings(), tools = await checkTools();
  return {
    now, disk, voice: voice.running, job: job && { name: job.name, step: job.step, progress: job.progress }, seen, tools,
    ai: !!(s.openaiApiKey || s.anthropicApiKey), youtube: s.youtubeAccounts.length, awake: s.keepAwake === 'on', autostart: fs.existsSync(STARTUP) || fs.existsSync(OLD_STARTUP), alerts: s.alerts !== 'off',
    problems: problems({ posts, automations, seen, disk, voice, tools, started: G.started, now }),
    automations: automations.map((a) => ({ id: a.id, name: a.name, on: a.on, step: a.run ? `${a.run.title}: ${a.step || 'finishing'}` : '', next: a.on ? autopost.slots(a, now, 8)[0] || null : null })),
    next: posts.filter((p) => ['scheduled', 'handoff'].includes(p.status)).sort((a, b) => a.at - b.at).slice(0, 6).map((p) => ({ id: p.id, title: p.title, at: p.at, yt: p.yt.length, tiktok: [...Object.keys(p.tt || {}).map(() => 'Zernio'), ...(p.ext || [])], status: p.status })),
    today: posts.filter((p) => p.postedAt && new Date(p.postedAt).toDateString() === new Date(now).toDateString()).length,
  };
}

// FFmpeg and yt-dlp, checked once: a program installed later is only found after Clipnaut restarts anyway.
// One that does not answer within 15 s counts as there, so the control room never hangs on it.
const has = (cmd, arg) => Promise.race([run(cmd, [arg]).then(() => true, () => false), new Promise((ok) => setTimeout(ok, 15000, true).unref())]);
const checkTools = () => (G.tools ??= Promise.all([has('ffmpeg', '-version'), has('yt-dlp', '--version')]).then(([ffmpeg, ytdlp]) => (G.found = { ffmpeg, ytdlp })));

// ---------- Windows alerts ----------
const TOAST = `[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom, ContentType = WindowsRuntime] | Out-Null
$e = { param($t) [Security.SecurityElement]::Escape($t) }
$x = New-Object Windows.Data.Xml.Dom.XmlDocument
$x.LoadXml("<toast launch='http://localhost:5173/' activationType='protocol'><visual><binding template='ToastGeneric'><text>$(& $e $env:GL_TITLE)</text><text>$(& $e $env:GL_TEXT)</text></binding></visual></toast>")
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe').Show([Windows.UI.Notifications.ToastNotification]::new($x))`;
const ps = (script, env = {}) => spawn('powershell', ['-NoProfile', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { windowsHide: true, stdio: 'ignore', env: { ...process.env, ...env } });
export function toast(title, text) {
  if (process.platform !== 'win32') return;
  ps(TOAST, { GL_TITLE: title, GL_TEXT: text.slice(0, 250) }).on('error', () => {});
}

// ---------- staying awake, starting with Windows ----------
const G = (globalThis.growthlabControl ??= { told: new Set(), awake: null });
G.started ??= Date.now();
const AWAKE = `$p = ${process.pid}
Add-Type -Namespace GL -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'
while (Get-Process -Id $p -ErrorAction SilentlyContinue) { [GL.Power]::SetThreadExecutionState(2147483649) | Out-Null; Start-Sleep 30 }`; // the screen may still turn off
export function applyAwake() {
  const on = process.platform === 'win32' && getSettings().keepAwake === 'on';
  if (on && !G.awake) { G.awake = ps(AWAKE); G.awake.on('exit', () => { G.awake = null; }); } else if (!on && G.awake) { G.awake.kill(); G.awake = null; }
}
const STARTUP_DIR = path.join(process.env.APPDATA || os.homedir(), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
const STARTUP = path.join(STARTUP_DIR, 'Clipnaut.cmd'), OLD_STARTUP = path.join(STARTUP_DIR, 'GrowthLab.cmd'); // the name before Clipnaut
export function autostart(on) {
  if (process.platform !== 'win32') throw fail('This works on Windows only.');
  fs.rmSync(OLD_STARTUP, { force: true });
  if (!on) { fs.rmSync(STARTUP, { force: true }); return; }
  const cmd = path.resolve(fileURLToPath(new URL('..', import.meta.url)), 'start.cmd');
  if (!fs.existsSync(cmd)) throw fail('"start.cmd" was not found in the Clipnaut folder.');
  fs.writeFileSync(STARTUP, `@echo off\r\nstart "Clipnaut" /min "${cmd}"\r\n`);
}

// ---------- storage ----------
const size = (p) => { try { const s = fs.statSync(p); return s.isDirectory() ? fs.readdirSync(p).reduce((n, f) => n + size(path.join(p, f)), 0) : s.size; } catch { return 0; } };
export function storage() {
  const part = (name, label) => ({ name, label, bytes: size(path.join(DATA, name)) });
  return {
    free: free(), parts: [part('shorts', 'Shorts: videos and clips'), part('posts', 'Auto post: videos ready or posted'), part('under', 'Split videos'), part('music', 'Music'), part('clips', 'Voice clips'), part('banners', 'Banners')],
    jobs: shorts.list().filter((j) => ['done', 'error'].includes(j.status)).map((j) => ({ id: j.id, name: j.name, clips: j.clips.length, automation: j.automation || '', createdAt: j.createdAt, bytes: size(path.join(DATA, 'shorts', j.id)) })).sort((a, b) => b.bytes - a.bytes),
    posted: autopost.posts().filter((p) => p.status === 'posted' && !p.videoGone).map((p) => ({ id: p.id, bytes: size(path.join(DATA, 'posts', p.id, 'video.mp4')) })),
  };
}
// Posted videos are online already: the copy here can go, the history stays.
export function cleanPosted() {
  let bytes = 0;
  for (const p of autopost.posts()) if (p.status === 'posted' && !p.videoGone) bytes += autopost.dropVideo(p.id);
  return { bytes };
}

// "How is the work going", as a Telegram message.
export async function summary() {
  const d = await status(), bad = d.problems.filter((p) => p.level === 'bad'), when = (t) => new Date(t).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const day = results.recap(autopost.posts(), shorts.list(), d.now);
  return [
    `📊 Clipnaut, ${when(d.now)}`,
    bad.length ? `⚠️ ${bad.length} thing${bad.length > 1 ? 's' : ''} to fix:\n${bad.map((p) => `• ${p.text}`).join('\n')}` : '✅ Everything is running.',
    `📈 Last 24 hours: +${day.views} views, ${day.posted.length} posted${day.streak > 1 ? `, 🔥 ${day.streak} days in a row` : ''}`,
    `Posted today: ${d.today}`,
    d.next.length ? `Next posts:\n${d.next.slice(0, 4).map((p) => `• ${when(p.at)} ${p.title} (${[p.yt && 'YouTube', ...p.tiktok].filter(Boolean).join(', ')})`).join('\n')}` : 'Nothing scheduled.',
    d.automations.length ? `Automations:\n${d.automations.map((a) => `• ${a.name}: ${!a.on ? 'off' : a.step || (a.next ? `next free time ${when(a.next)}` : 'waiting')}`).join('\n')}` : '',
    d.job ? `Working on: ${d.job.name} (${d.job.step} ${d.job.progress || ''})` : '',
    remote.link() ? `🔗 ${remote.link()}` : '',
  ].filter(Boolean).join('\n\n');
}
remote.setStatus(summary);

export function tick() {
  const list = problems({ posts: autopost.posts(), automations: autopost.automations(), seen: autopost.seen(), disk: free(), voice: null, tools: G.found, started: G.started });
  const bad = list.filter((p) => p.level === 'bad'), fresh = bad.filter((p) => !G.told.has(p.id));
  for (const id of G.told) if (!bad.some((p) => p.id === id)) G.told.delete(id); // solved: may be told again later
  for (const p of fresh) G.told.add(p.id);
  if (fresh.length) remote.tell(`⚠️ Clipnaut needs you:\n${fresh.map((p) => `• ${p.text}`).join('\n')}`);
  // Each post that went out, once; and a summary every morning.
  const posted = autopost.posts().filter((p) => p.status === 'posted');
  if (G.posted) for (const p of posted.filter((x) => !G.posted.has(x.id))) remote.tell(`✅ Posted: ${p.title}\n${Object.entries(p.results).map(([k, r]) => `• ${k.replace(/^ext:/, 'TikTok ')}${r.url ? ` ${r.url}` : ''}`).join('\n')}`);
  G.posted = new Set(posted.map((p) => p.id));
  const today = new Date().toDateString();
  if (new Date().getHours() >= 9 && G.digest !== today) { if (G.digest) summary().then(remote.tell).catch(() => {}); G.digest = today; }
  if (fresh.length && getSettings().alerts !== 'off') toast(fresh.length > 1 ? `Clipnaut: ${fresh.length} things need you` : 'Clipnaut needs you', fresh.map((p) => p.text).join(' · '));
}
if (!process.env.NODE_TEST_CONTEXT) {
  clearInterval(G.timer);
  G.timer = setInterval(() => { try { tick(); } catch (e) { console.error('Control:', e.message); } }, 60000);
  applyAwake();
  checkTools();
}
