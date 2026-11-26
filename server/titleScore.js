// Rule-based title scoring on four axes: emotion, clarity, reading age, length.
const clamp = (x) => Math.round(Math.min(100, Math.max(0, x)));

const POWER = new Set(('amazing best worst secret secrets shocking insane ultimate easy easiest free never always ' +
  'stop why how mistake mistakes truth hidden crazy unbelievable fastest simple proven powerful epic ' +
  'surprising banned dangerous perfect quick instantly finally actually really nobody everyone').split(' '));

const words = (t) => t.toLowerCase().match(/[a-z0-9']+/g) || [];

function syllables(w) {
  const m = w.replace(/e$/, '').match(/[aeiouy]+/g);
  return Math.max(1, m ? m.length : 1);
}

export function scoreTitle(title) {
  const t = title.trim(), w = words(t);
  const len = t.length;

  // Length: 30-60 chars shows fully on most screens.
  const length = len === 0 ? 0 : len < 30 ? clamp(40 + len * 2) : len <= 60 ? 100 : clamp(100 - (len - 60) * 4);

  // Reading age: Flesch-Kincaid grade; grade 6 or lower is easiest to scan.
  const syl = w.reduce((s, x) => s + syllables(x), 0);
  const grade = w.length ? 0.39 * w.length + 11.8 * (syl / w.length) - 15.59 : 0;
  const reading_age = w.length ? clamp(100 - Math.max(0, grade - 6) * 12) : 0;

  // Emotion: power words, numbers, questions, exclamations.
  const power = w.filter((x) => POWER.has(x)).length;
  const emotion = clamp(power * 30 + (/\d/.test(t) ? 20 : 0) + (/[?!]/.test(t) ? 15 : 0) + (/\byou(r)?\b/i.test(t) ? 15 : 0));

  // Clarity: penalize shouting, punctuation spam, long words, too many words.
  const letters = t.replace(/[^a-z]/gi, '');
  const caps = letters ? (letters.replace(/[^A-Z]/g, '').length / letters.length) : 0;
  const longWords = w.filter((x) => x.length > 12).length;
  const clarity = w.length ? clamp(100 - (caps > 0.5 ? 35 : 0) - (/[!?.]{2,}/.test(t) ? 20 : 0) - longWords * 15 - Math.max(0, w.length - 12) * 6) : 0;

  const overall = clamp(0.25 * length + 0.25 * reading_age + 0.25 * emotion + 0.25 * clarity);
  return { title: t, overall, emotion, clarity, reading_age, length, chars: len };
}
