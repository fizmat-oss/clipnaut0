// Keys live in the user's home folder, not the project, so OneDrive never syncs them.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DATA } from './paths.js';

const FILE = process.env.GROWTHLAB_SETTINGS || path.join(DATA, 'settings.json'); // the variable is for tests
const SECRET = ['youtubeApiKey', 'anthropicApiKey', 'openaiApiKey', 'pollinationsKey', 'cloudflareToken', 'googleClientId', 'googleClientSecret', 'zernioKey', 'telegramToken'];
const PLAIN = ['aiProvider', 'openaiBaseUrl', 'openaiModel', 'myChannel', 'cloudflareAccount', 'alerts', 'keepAwake', 'blockedWords', 'remote']; // not secret: shown back in full
const EDITABLE = [...SECRET, ...PLAIN];

const read = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; } };

// youtubeAccounts: every connected channel. youtubeChannel / googleRefreshToken: the one in use.
export function getSettings() {
  const s = read();
  // Older versions stored a single connection.
  const list = s.youtubeAccounts || (s.googleRefreshToken && s.youtubeChannel?.id ? [{ ...s.youtubeChannel, refreshToken: s.googleRefreshToken }] : []);
  const a = list.find((x) => x.id === s.youtubeActive) || list[0];
  return { ...s, youtubeAccounts: list, youtubeChannel: a ? { id: a.id, title: a.title, thumbnail: a.thumbnail } : null, googleRefreshToken: a?.refreshToken };
}

export function saveYoutubeAccounts(list, active) {
  return saveSettings({ youtubeAccounts: list, youtubeActive: active, googleRefreshToken: null, youtubeChannel: null });
}

export function saveSettings(patch) {
  const next = { ...read(), ...patch };
  for (const k of Object.keys(next)) if (next[k] === '' || next[k] == null) delete next[k];
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(next, null, 2), { mode: 0o600 });
  fs.renameSync(`${FILE}.tmp`, FILE); // never half-written: a crash or power cut must not lose the keys
  return next;
}

// What the browser may see: whether each key is set and its last 4 chars, never the key itself.
export function publicSettings() {
  const s = getSettings(), out = {};
  for (const k of SECRET) out[k] = s[k] ? `••••${s[k].slice(-4)}` : '';
  for (const k of PLAIN) out[k] = s[k] || '';
  out.youtubeChannel = s.youtubeChannel;
  out.youtubeAccounts = s.youtubeAccounts.map(({ id, title, thumbnail }) => ({ id, title, thumbnail }));
  return out;
}

export const pickEditable = (body) =>
  Object.fromEntries(EDITABLE.filter((k) => typeof body[k] === 'string').map((k) => [k, body[k].trim()]));

export function youtubeKey() {
  const k = getSettings().youtubeApiKey || process.env.YT_API_KEY;
  if (!k) throw Object.assign(new Error('Add your YouTube API key on the Settings page.'), { status: 400 });
  return k;
}
