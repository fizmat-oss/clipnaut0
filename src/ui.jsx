import { useEffect, useState } from 'react';
import { fmt, tone } from './api.js';

// Counts up to the number inside a label like "3.5K" or "+6".
export function CountUp({ value }) {
  const m = /^([+-]?)(\d+(?:\.\d+)?)(\D*)$/.exec(String(value));
  const [k, setK] = useState(0);
  useEffect(() => {
    setK(0);
    if (!m || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) { setK(1); return undefined; }
    const started = Date.now();
    const t = setInterval(() => { const p = Math.min(1, (Date.now() - started) / 700); setK(1 - (1 - p) ** 3); if (p === 1) clearInterval(t); }, 30);
    return () => clearInterval(t);
  }, [value]);
  if (!m || k === 1) return <>{value}</>;
  return <>{m[1]}{(+m[2] * k).toFixed(m[2].split('.')[1]?.length || 0)}{m[3]}</>;
}

export function Score({ label, value, invert }) {
  return (
    <div className={`score ${tone(invert ? 100 - value : value)}`}>
      <div className="score-value"><CountUp value={value} /></div>
      <div className="score-label">{label}</div>
    </div>
  );
}

export function Stat({ label, value }) {
  return <div className="score plain-stat"><div className="score-value"><CountUp value={value} /></div><div className="score-label">{label}</div></div>;
}

// Runs an async action with loading + error state. run(fn) returns fn's result or undefined on error.
export function useAction() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  async function run(fn) {
    setLoading(true); setError('');
    try { return await fn(); } catch (e) { setError(e.message); } finally { setLoading(false); }
  }
  return { loading, error, run };
}

export const ErrorText = ({ error }) => (error ? <p className="error" role="alert">{error}</p> : null);

export function SearchForm({ label, placeholder, onSubmit, loading, initial = '', children }) {
  const [q, setQ] = useState(initial);
  return (
    <form className="row" onSubmit={(e) => { e.preventDefault(); if (q.trim()) onSubmit(q.trim()); }}>
      <label className="sr-only" htmlFor={label}>{label}</label>
      <input id={label} value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} />
      {children}
      <button disabled={loading}>{loading ? 'Working…' : 'Go'}</button>
    </form>
  );
}

export function VideoList({ videos, extra }) {
  return (
    <ol className="videos">
      {videos.map((v) => (
        <li key={v.id}>
          {v.thumbnail && <img src={v.thumbnail} alt="" width="120" height="68" loading="lazy" />}
          <div>
            <a href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer">{v.title}</a>
            <div className="muted">
              {v.channel} · {fmt(v.views)} views{v.subscribers ? ` · ${fmt(v.subscribers)} subs` : ''} · {v.publishedAt.slice(0, 10)}
            </div>
            {extra?.(v)}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function CopyButton({ text }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="secondary small" onClick={async () => {
      await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500);
    }}>{done ? 'Copied' : 'Copy'}</button>
  );
}
