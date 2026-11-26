// Google OAuth for posting to the user's own channel (an API key can only read).
import crypto from 'node:crypto';
import https from 'node:https';
import { getSettings, saveYoutubeAccounts } from './settings.js';
import { imageBytes } from './image.js';

const SCOPES = 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/youtube.force-ssl https://www.googleapis.com/auth/yt-analytics.readonly'; // force-ssl: edit videos, read and answer comments
const pendingStates = new Map(); // state -> expiry, guards the callback against CSRF
const tokens = new Map(); // channel id -> { value, expires }

const fail = (message, status = 400) => Object.assign(new Error(message), { status });
export const redirectUri = (req) => `http://${req.headers.host}/api/youtube/callback`;

function client() {
  const { googleClientId: id, googleClientSecret: secret } = getSettings();
  if (!id || !secret) throw fail('Add your Google OAuth client ID and secret on the Settings page first.');
  return { id, secret };
}

export function authUrl(req) {
  const { id } = client();
  const state = crypto.randomUUID();
  pendingStates.set(state, Date.now() + 10 * 60000);
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: id, redirect_uri: redirectUri(req), response_type: 'code', scope: SCOPES,
    access_type: 'offline', prompt: 'consent select_account', state,
  });
}

async function tokenRequest(params) {
  const { id, secret } = client();
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_secret: secret, ...params }),
  });
  const body = await res.json();
  if (!res.ok) throw fail(`Google sign-in failed: ${body.error_description || body.error}`, 502);
  return body;
}

export async function handleCallback(req, url) {
  const state = url.searchParams.get('state');
  const expiry = pendingStates.get(state);
  pendingStates.delete(state);
  if (!expiry || expiry < Date.now()) throw fail('Sign-in link expired. Click "Connect YouTube" again.');
  if (url.searchParams.get('error')) throw fail(`Google sign-in was cancelled: ${url.searchParams.get('error')}`);
  const t = await tokenRequest({ code: url.searchParams.get('code'), grant_type: 'authorization_code', redirect_uri: redirectUri(req) });
  if (!t.refresh_token) throw fail('Google did not return a refresh token. Remove the app at myaccount.google.com/permissions and connect again.');
  const token = { value: t.access_token, expires: Date.now() + (t.expires_in - 60) * 1000 };
  const res = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', { headers: { Authorization: `Bearer ${token.value}` } });
  const [c] = (await res.json()).items || [];
  if (!c) throw fail('There is no YouTube channel on that Google account.');
  tokens.set(c.id, token);
  addAccount({ id: c.id, title: c.snippet.title, thumbnail: c.snippet.thumbnails?.default?.url, refreshToken: t.refresh_token });
}

// Connecting a channel again replaces its old sign-in. The newest connection becomes the one in use.
export function addAccount(account) {
  saveYoutubeAccounts([...getSettings().youtubeAccounts.filter((x) => x.id !== account.id), account], account.id);
}

export function disconnect(id) {
  const { youtubeAccounts: list, youtubeChannel } = getSettings(), rest = list.filter((x) => x.id !== id);
  if (rest.length === list.length) throw fail('That channel is not connected.', 404);
  tokens.delete(id);
  saveYoutubeAccounts(rest, youtubeChannel.id === id ? null : youtubeChannel.id);
}

export function useAccount(id) {
  const { youtubeAccounts: list } = getSettings();
  if (!list.some((x) => x.id === id)) throw fail('That channel is not connected.', 404);
  saveYoutubeAccounts(list, id);
}

// No id: the channel in use.
export async function accessToken(id) {
  const { youtubeAccounts: list, youtubeChannel } = getSettings();
  const a = list.find((x) => x.id === (id || youtubeChannel?.id));
  if (!a) throw fail(id ? 'That YouTube channel is not connected.' : 'Connect your YouTube channel on the Settings page first.');
  const known = tokens.get(a.id);
  if (known && known.expires > Date.now()) return known.value;
  const t = await tokenRequest({ refresh_token: a.refreshToken, grant_type: 'refresh_token' }).catch((e) => {
    throw /expired|revoked|invalid_grant/i.test(e.message) ? fail(`The YouTube sign-in for "${a.title}" has expired. Connect it again in Settings.`, 401) : e;
  });
  tokens.set(a.id, { value: t.access_token, expires: Date.now() + (t.expires_in - 60) * 1000 });
  return t.access_token;
}

// Streams the browser's request body (the video file) straight to YouTube via a resumable upload.
export async function uploadVideo(req, url) {
  const size = Number(req.headers['content-length']);
  if (!size) throw fail('No video file received.');
  const p = url.searchParams;
  const privacy = ['private', 'unlisted', 'public'].includes(p.get('privacy')) ? p.get('privacy') : 'private';
  const meta = {
    snippet: {
      title: (p.get('title') || 'Untitled').slice(0, 100),
      description: (p.get('description') || '').slice(0, 5000),
      tags: (p.get('tags') || '').split(',').map((t) => t.trim()).filter(Boolean),
      categoryId: '22',
    },
    status: { privacyStatus: privacy, selfDeclaredMadeForKids: p.get('kids') === 'true', ...(p.get('ai') === 'true' && { containsSyntheticMedia: true }) }, // pictures and voice made by AI must be declared
  };
  const auth = `Bearer ${await accessToken(p.get('channel'))}`;
  const type = req.headers['content-type'] || 'video/*';
  const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: { Authorization: auth, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Length': String(size), 'X-Upload-Content-Type': type },
    body: JSON.stringify(meta),
  });
  if (!init.ok) throw fail(`YouTube refused the upload: ${(await init.json()).error?.message}`, 502);

  const video = await new Promise((resolve, reject) => {
    const put = https.request(init.headers.get('location'), { method: 'PUT', headers: { Authorization: auth, 'Content-Length': size, 'Content-Type': type } }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => {
        try {
          const json = JSON.parse(body);
          res.statusCode < 300 ? resolve(json) : reject(fail(`Upload failed: ${json.error?.message || res.statusCode}`, 502));
        } catch { reject(fail(`Upload failed (${res.statusCode})`, 502)); }
      });
    });
    put.on('error', reject);
    req.on('error', reject);
    req.pipe(put);
  });
  return { id: video.id, url: `https://www.youtube.com/watch?v=${video.id}`, privacy: video.status?.privacyStatus };
}

// Generates a thumbnail with the free image API and sets it on an uploaded video.
export async function setThumbnail({ videoId, prompt, seed, channel }) {
  if (!/^[\w-]{11}$/.test(videoId || '')) throw fail('Invalid video id.');
  return setThumbnailBytes(videoId, await imageBytes(prompt, seed, 1280, 720), channel);
}

export async function setThumbnailBytes(videoId, img, channel) {
  const res = await fetch(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${videoId}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await accessToken(channel)}`, 'Content-Type': img.type },
    body: img.bytes,
  });
  if (!res.ok) throw fail(`Could not set thumbnail: ${(await res.json()).error?.message}`, 502);
}
