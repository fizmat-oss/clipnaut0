// Optimize Studio: the user's own videos, edited through the YouTube API with their Google sign-in.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { accessToken } from './youtubeAuth.js';
import { getSettings } from './settings.js';
import { seconds } from './youtube.js';
import { keyword } from './research.js';
import { peek } from './cache.js';
import { DATA } from './paths.js';

const YT = 'https://www.googleapis.com/youtube/v3';
const HISTORY = path.join(DATA, 'history.json');
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const videoId = (id) => { if (!/^[\w-]{11}$/.test(id || '')) throw fail('Invalid video id.'); return id; };

async function call(p, params, { method = 'GET', body } = {}) {
  const res = await fetch(`${YT}/${p}?${new URLSearchParams(params)}`, {
    method,
    headers: { Authorization: `Bearer ${await accessToken()}`, ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  const j = await res.json().catch(() => ({}));
  if (res.ok) return j;
  const msg = j.error?.message || `YouTube API ${res.status}`;
  const reason = j.error?.errors?.[0]?.reason;
  if (/insufficient.*scope/i.test(msg) || reason === 'insufficientPermissions') throw fail('Reconnect YouTube in Settings (Disconnect, then Connect) to allow editing videos and reading comments.', 403);
  if (reason === 'commentsDisabled' || reason === 'playlistNotFound') return { items: [] }; // a channel with no uploads has no playlist
  throw fail(`YouTube: ${msg.replace(/<[^>]+>/g, '')}`, 502);
}

const toMine = (v) => ({
  id: v.id, title: v.snippet.title, description: v.snippet.description, tags: v.snippet.tags || [],
  thumbnail: v.snippet.thumbnails?.medium?.url, publishedAt: v.snippet.publishedAt, channel: v.snippet.channelTitle,
  views: +(v.statistics?.viewCount || 0), likes: +(v.statistics?.likeCount || 0), comments: +(v.statistics?.commentCount || 0),
  privacy: v.status?.privacyStatus, seconds: seconds(v.contentDetails?.duration),
});

export async function myVideos() {
  if (!getSettings().youtubeChannel) throw fail('Connect your YouTube channel on the Settings page first.');
  const { items: [ch] = [] } = await call('channels', { part: 'contentDetails', mine: 'true' });
  if (!ch) throw fail('There is no YouTube channel on the connected Google account.');
  const list = await call('playlistItems', { part: 'contentDetails', playlistId: ch.contentDetails.relatedPlaylists.uploads, maxResults: 50 });
  const ids = list.items.map((i) => i.contentDetails.videoId);
  if (!ids.length) return [];
  return (await call('videos', { part: 'snippet,statistics,status,contentDetails', id: ids.join(',') })).items.map(toMine);
}

const readHistory = () => { try { return JSON.parse(fs.readFileSync(HISTORY, 'utf8')); } catch { return {}; } };
export const history = (id) => readHistory()[videoId(id)] || [];

// YouTube counts a tag with spaces as if it were quoted, plus a comma between tags.
export const tagLength = (tags) => tags.reduce((n, t) => n + t.length + (t.includes(' ') ? 2 : 0), 0) + Math.max(0, tags.length - 1);

export function cleanEdit({ title, description, tags }) {
  title = String(title ?? '').trim();
  description = String(description ?? '');
  tags = [...new Set((Array.isArray(tags) ? tags : []).map((t) => String(t).replace(/[<>,"]/g, '').trim()).filter(Boolean))];
  if (!title) throw fail('The title cannot be empty.');
  if (title.length > 100) throw fail('Titles can be up to 100 characters.');
  if (Buffer.byteLength(description) > 5000) throw fail('Descriptions can be up to 5,000 bytes (some letters count as 2).');
  if (/[<>]/.test(title + description)) throw fail('YouTube does not allow < or > in titles and descriptions.');
  if (tagLength(tags) > 500) throw fail('Tags can be up to 500 characters in total.');
  return { title, description, tags };
}

export async function save({ id, ...edit }) {
  const next = cleanEdit(edit);
  const { items: [v] = [] } = await call('videos', { part: 'snippet', id: videoId(id) });
  if (!v) throw fail('Video not found.', 404);
  // Keep the old version before changing anything, so it can always be restored.
  const all = readHistory();
  all[id] = [{ at: Date.now(), title: v.snippet.title, description: v.snippet.description, tags: v.snippet.tags || [] }, ...(all[id] || [])].slice(0, 20);
  fs.writeFileSync(HISTORY, JSON.stringify(all));
  // videos.update replaces the whole snippet, so carry over what is not edited here.
  const { categoryId, defaultLanguage, defaultAudioLanguage } = v.snippet;
  const snippet = { categoryId, ...(defaultLanguage && { defaultLanguage }), ...(defaultAudioLanguage && { defaultAudioLanguage }), ...next };
  const out = await call('videos', { part: 'snippet' }, { method: 'PUT', body: { id, snippet } });
  return { title: out.snippet.title, description: out.snippet.description, tags: out.snippet.tags || [] };
}

export async function comments(id) {
  const j = await call('commentThreads', { part: 'snippet', videoId: videoId(id), maxResults: 50, order: 'time', textFormat: 'plainText' });
  return j.items.map((t) => {
    const c = t.snippet.topLevelComment.snippet;
    return { id: t.id, author: c.authorDisplayName, text: c.textDisplay, likes: c.likeCount, at: c.publishedAt, replies: t.snippet.totalReplyCount };
  });
}

export async function reply({ id, text }) {
  text = String(text || '').trim();
  if (!/^[\w.-]{10,80}$/.test(id || '')) throw fail('Invalid comment id.');
  if (!text || text.length > 2000) throw fail('Write a reply of up to 2,000 characters.');
  await call('comments', { part: 'snippet' }, { method: 'POST', body: { snippet: { parentId: id, textOriginal: text } } });
  return { ok: true };
}

// cachedOnly: scores already known, without spending quota (100 units per new tag).
export async function tagScores({ tags, cachedOnly }) {
  const out = {};
  for (const raw of (Array.isArray(tags) ? tags : []).slice(0, 40)) {
    const t = String(raw).toLowerCase().trim().slice(0, 100);
    const hit = t && (cachedOnly ? peek(`kw2:${t}`) : await keyword(t));
    if (hit) out[t] = hit.stats.overall;
  }
  return out;
}
