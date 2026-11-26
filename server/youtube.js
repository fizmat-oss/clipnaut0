// YouTube Data API v3 reads (API key). Quota: search = 100 units, other lists = 1 unit.
import { getSettings } from './settings.js';
import { accessToken } from './youtubeAuth.js';

const YT = 'https://www.googleapis.com/youtube/v3';

export async function yt(path, params, key) {
  let res = await fetch(`${YT}/${path}?${new URLSearchParams({ ...params, key })}`);
  let body = await res.json();
  // A wrong key: the connected channel's sign-in can read YouTube too.
  if (res.status === 400 && /API key not valid/i.test(body.error?.message) && getSettings().youtubeAccounts.length) {
    res = await fetch(`${YT}/${path}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${await accessToken()}` } });
    body = await res.json();
  }
  if (!res.ok) throw Object.assign(new Error(body.error?.message || `YouTube API ${res.status}`), { status: 502 });
  return body.items || [];
}

const num = (x) => Number(x || 0);

// ISO 8601 duration (PT1H2M3S) to seconds.
export const seconds = (d = '') => {
  const [, days, h, m, s] = d.match(/P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?/) || [];
  return num(days) * 86400 + num(h) * 3600 + num(m) * 60 + num(s);
};

function toVideo(v, subsByChannel = new Map()) {
  return {
    id: v.id,
    title: v.snippet.title,
    channel: v.snippet.channelTitle,
    channelId: v.snippet.channelId,
    thumbnail: v.snippet.thumbnails?.medium?.url,
    seconds: seconds(v.contentDetails?.duration),
    publishedAt: v.snippet.publishedAt,
    language: v.snippet.defaultAudioLanguage || v.snippet.defaultLanguage || '',
    tags: v.snippet.tags || [],
    views: num(v.statistics?.viewCount),
    likes: num(v.statistics?.likeCount),
    comments: num(v.statistics?.commentCount),
    subscribers: subsByChannel.get(v.snippet.channelId) || 0,
  };
}

async function channelsById(ids, key) {
  if (!ids.length) return [];
  return yt('channels', { part: 'snippet,statistics,contentDetails', id: [...new Set(ids)].join(',') }, key);
}

// Videos for ids, enriched with channel subscribers and the channel's average views per video.
async function videosWithChannels(ids, key) {
  if (!ids.length) return [];
  const videos = await yt('videos', { part: 'snippet,statistics,contentDetails', id: ids.join(',') }, key);
  const channels = await channelsById(videos.map((v) => v.snippet.channelId), key);
  const subs = new Map(channels.map((c) => [c.id, num(c.statistics.subscriberCount)]));
  const thumbs = new Map(channels.map((c) => [c.id, c.snippet.thumbnails?.default?.url]));
  const avg = new Map(channels.map((c) => [c.id, num(c.statistics.viewCount) / Math.max(1, num(c.statistics.videoCount))]));
  return videos.map((v) => ({ ...toVideo(v, subs), channelAvgViews: Math.round(avg.get(v.snippet.channelId) || 0), channelThumb: thumbs.get(v.snippet.channelId) }));
}

export async function topVideos(term, key) {
  const hits = await yt('search', { part: 'id', q: term, type: 'video', maxResults: 10 }, key);
  return videosWithChannels(hits.map((h) => h.id.videoId).filter(Boolean), key);
}

// Videos that beat their own channel's average by the most ("outliers").
export async function outliers(term, days, key, extra = {}) {
  const publishedAfter = new Date(Date.now() - days * 86400000).toISOString();
  const hits = await yt('search', { part: 'id', q: term, type: 'video', order: 'viewCount', publishedAfter, maxResults: 25, ...extra }, key);
  const videos = await videosWithChannels(hits.map((h) => h.id.videoId).filter(Boolean), key);
  return videos
    .map((v) => ({
      ...v,
      breakout: +(v.views / Math.max(1, v.channelAvgViews)).toFixed(1),
      vph: +(v.views / Math.max(1, (Date.now() - Date.parse(v.publishedAt)) / 3600000)).toFixed(1),
    }))
    .sort((a, b) => b.breakout - a.breakout);
}

// Accepts @handle, a channel URL, a UC… id, or a name to search for.
export async function resolveChannelId(input, key) {
  const s = input.trim();
  const id = s.match(/(UC[\w-]{22})/)?.[1];
  if (id) return id;
  const handle = s.match(/@([\w.-]+)/)?.[1];
  if (handle) {
    const [c] = await yt('channels', { part: 'id', forHandle: `@${handle}` }, key);
    if (c) return c.id;
  }
  const [hit] = await yt('search', { part: 'id', q: s, type: 'channel', maxResults: 1 }, key);
  if (!hit) throw Object.assign(new Error(`No channel found for "${s}"`), { status: 404 });
  return hit.id.channelId;
}

export async function channelReport(input, key) {
  const [c] = await channelsById([await resolveChannelId(input, key)], key);
  if (!c) throw Object.assign(new Error('Channel not found'), { status: 404 });
  const uploads = c.contentDetails.relatedPlaylists.uploads;
  const items = await yt('playlistItems', { part: 'contentDetails', playlistId: uploads, maxResults: 20 }, key);
  const videos = (await videosWithChannels(items.map((i) => i.contentDetails.videoId), key))
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  const recentAvg = videos.reduce((s, v) => s + v.views, 0) / Math.max(1, videos.length);
  return {
    id: c.id,
    title: c.snippet.title,
    handle: c.snippet.customUrl,
    description: c.snippet.description,
    thumbnail: c.snippet.thumbnails?.medium?.url,
    country: c.snippet.country,
    createdAt: c.snippet.publishedAt,
    subscribers: num(c.statistics.subscriberCount),
    views: num(c.statistics.viewCount),
    videoCount: num(c.statistics.videoCount),
    recentAvgViews: Math.round(recentAvg),
    videos: videos.map(({ tags, channelAvgViews, ...v }) => ({ ...v, vsRecentAvg: +(v.views / Math.max(1, recentAvg)).toFixed(1) })),
  };
}
