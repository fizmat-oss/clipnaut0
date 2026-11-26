// Original keyword scoring. Inputs are the top YouTube results for a term.
const clamp = (x) => Math.min(100, Math.max(0, x));
const median = (a) => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const log7 = (n) => Math.log10(n + 1) / 7; // 0..1 for 0..10M

// videos: [{ title, views, subscribers, publishedAt }]
export function scoreKeyword(term, videos, now = Date.now()) {
  if (!videos.length) return { volume: 0, competition: 0, overall: 0, estimated_monthly_search: 0, momentum: 0 };
  const t = term.toLowerCase();
  const titleMatch = videos.filter((v) => v.title.toLowerCase().includes(t)).length / videos.length;
  // Big channels + big views + exact-title targeting = hard to rank.
  const competition = Math.round(clamp(100 * (
    0.45 * log7(median(videos.map((v) => v.views))) +
    0.25 * log7(median(videos.map((v) => v.subscribers))) +
    0.30 * titleMatch)));
  const viewsPerDay = videos.reduce((s, v) =>
    s + v.views / Math.max(1, (now - Date.parse(v.publishedAt)) / 86400000), 0);
  // shortcut: assumes ~5% of top-result views come from this search; replace when real search data is available
  const estimated_monthly_search = Math.round(viewsPerDay * 30 * 0.05);
  const volume = Math.round(clamp(100 * Math.log10(estimated_monthly_search + 1) / 6));
  const overall = Math.round(0.6 * volume + 0.4 * (100 - competition));
  // Share of current views/day going to videos under 30 days old: high = fresh interest.
  const fresh = videos.reduce((s, v) => {
    const days = (now - Date.parse(v.publishedAt)) / 86400000;
    return days < 30 ? s + v.views / Math.max(1, days) : s;
  }, 0);
  const momentum = Math.round(clamp(100 * fresh / Math.max(1, viewsPerDay)));
  return { volume, competition, overall, estimated_monthly_search, momentum };
}

// Most common tags across the top results, excluding the term itself.
export function relatedKeywords(term, videos, limit = 15) {
  const t = term.toLowerCase(), counts = new Map();
  for (const v of videos) for (const tag of new Set((v.tags || []).map((x) => x.toLowerCase().trim())))
    if (tag && tag !== t) counts.set(tag, (counts.get(tag) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([term, count]) => ({ term, count }));
}
