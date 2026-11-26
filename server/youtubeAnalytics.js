// Official YouTube Analytics for the connected channel.
import { accessToken } from './youtubeAuth.js';
import { myVideos } from './optimize.js';

const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const iso = (t) => new Date(t).toISOString().slice(0, 10);

async function report(params) {
  const res = await fetch(`https://youtubeanalytics.googleapis.com/v2/reports?${new URLSearchParams({ ids: 'channel==MINE', ...params })}`, { headers: { Authorization: `Bearer ${await accessToken()}` } });
  const j = await res.json().catch(() => ({}));
  if (res.ok) return (j.rows || []).map((r) => Object.fromEntries(j.columnHeaders.map((h, i) => [h.name, r[i]])));
  const msg = j.error?.message || `YouTube Analytics ${res.status}`;
  if (/has not been used|is disabled/i.test(msg)) {
    const project = msg.match(/project (\d+)/)?.[1] || ''; // the API must be on in the project that owns the client ID
    throw Object.assign(fail(`The "YouTube Analytics API" is off in the Google project Clipnaut uses (${project}). Turn it on with this link, wait a few minutes, then reload.`, 403), { link: `https://console.cloud.google.com/apis/library/youtubeanalytics.googleapis.com?project=${project}` });
  }
  if (/insufficient/i.test(msg)) throw fail('Reconnect YouTube in Settings (Disconnect, then Connect) to allow analytics.', 403);
  throw fail(`YouTube Analytics: ${msg}`, 502);
}

// Days YouTube has no row for are zero days; the chart needs them. Days after the last row are not processed yet.
export function fillDays(rows, start, end) {
  const by = new Map(rows.map((r) => [r.day, r])), out = [];
  for (let t = Date.parse(start); t <= Date.parse(end); t += 86400000) out.push({ day: iso(t), value: by.get(iso(t))?.views || 0 });
  return out;
}

export async function analytics(days) {
  const videos = await myVideos(); // current counts work even without the Analytics API
  const basic = videos.map((v) => ({ id: v.id, title: v.title, at: v.publishedAt, views: v.views, likes: v.likes, comments: v.comments }));
  const end = iso(Date.now() - 86400000), start = iso(Date.now() - days * 86400000); // YouTube's numbers lag a day or more
  const period = { startDate: start, endDate: end };
  try {
    const metrics = 'views,estimatedMinutesWatched,averageViewDuration,subscribersGained,subscribersLost,likes,comments';
    const [[total = {}], byDay, top] = await Promise.all([
      report({ ...period, metrics }),
      report({ ...period, metrics: 'views', dimensions: 'day', sort: 'day' }),
      report({ ...period, metrics: 'views,estimatedMinutesWatched,averageViewPercentage', dimensions: 'video', sort: '-views', maxResults: 25 }),
    ]);
    const more = new Map(top.map((r) => [r.video, r]));
    return { total, daily: fillDays(byDay, start, byDay.at(-1)?.day || end), videos: basic.map((v) => ({ ...v, periodViews: more.get(v.id)?.views ?? 0, watched: more.get(v.id)?.averageViewPercentage ?? null })) };
  } catch (e) {
    if (e.status === 403) return { problem: e.message, link: e.link, videos: basic };
    throw e;
  }
}
