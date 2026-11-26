// Puts times on a known text: words the speech-to-text heard the same way keep its times, the others share the gap between them.
const bare = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

// text: the right words. heard: [{ word, start, end }]. Returns [{ word, start, end }] for every word of text.
export function alignWords(text, heard, from, to) {
  const words = text.split(/\s+/).filter(Boolean), a = words.map(bare), b = heard.map((h) => bare(h.word)), n = a.length, m = b.length;
  // Longest common subsequence.
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] && a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = words.map((word) => ({ word }));
  for (let i = 0, j = 0; i < n && j < m;) {
    if (a[i] && a[i] === b[j]) { out[i].start = heard[j].start; out[i].end = heard[j].end; i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  }
  for (let i = 0; i < n; i++) {
    if (out[i].start !== undefined) continue;
    let j = i;
    while (j < n && out[j].start === undefined) j++;
    const start = i ? out[i - 1].end : from, end = Math.max(start, j < n ? out[j].start : to);
    const total = words.slice(i, j).reduce((s, w) => s + w.length + 1, 0);
    let t = start;
    for (let k = i; k < j; k++) { const d = ((end - start) * (words[k].length + 1)) / total; out[k].start = t; out[k].end = t += d; } // longer words take longer
    i = j - 1;
  }
  return out;
}
