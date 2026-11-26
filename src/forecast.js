// Rough 14-day view range from the channel's own other videos of the same kind (Short / long video).
// shortcut: assumes this share of 14-day views by each day; replace with YouTube Analytics data when available
const GROWTH = [[0, 0], [1, 0.55], [3, 0.8], [7, 0.93], [14, 1]];
const isShort = (v) => v.seconds <= 180;

function growthAt(days) {
  const i = GROWTH.findIndex(([d]) => d >= days);
  if (i < 0) return 1;
  const [d1, g1] = GROWTH[i], [d0, g0] = GROWTH[i - 1] || [0, 0];
  return d1 === d0 ? g1 : g0 + (g1 - g0) * ((days - d0) / (d1 - d0));
}

const quantile = (sorted, q) => {
  const i = (sorted.length - 1) * q, lo = Math.floor(i);
  return sorted[lo] + (sorted[Math.ceil(i)] - sorted[lo]) * (i - lo);
};

export function forecast(video, all, now = Date.now()) {
  const age = (v) => (now - Date.parse(v.publishedAt)) / 86400000;
  // Videos younger than 14 days are projected to day 14 first.
  const views = all.filter((v) => v.id !== video.id && isShort(v) === isShort(video) && age(v) >= 1)
    .map((v) => v.views / growthAt(age(v))).sort((a, b) => a - b);
  if (views.length < 3) return null;
  const [low, mid, high] = [0.1, 0.5, 0.9].map((q) => quantile(views, q));
  return { based: views.length, points: GROWTH.map(([day, g]) => ({ day, low: Math.round(low * g), mid: Math.round(mid * g), high: Math.round(high * g) })) };
}
