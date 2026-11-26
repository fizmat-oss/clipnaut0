import { useEffect, useState } from 'react';
import { RefreshCw, Sparkles } from 'lucide-react';
import { api, fmt } from '../api.js';
import { ErrorText, Stat, useAction } from '../ui.jsx';

// Average views per group, as bars.
function Bars({ title, rows }) {
  const max = Math.max(1, ...rows.map((r) => r.views));
  return (
    <section className="panel">
      <h2>{title}</h2>
      <ul className="bars">{rows.map((r) => (
        <li key={r.name}><span className="bar-name">{r.name}</span><span className="bar-track" aria-hidden="true"><span className="bar-fill" style={{ width: `${Math.max(2, (r.views / max) * 100)}%` }} /></span><span className="bar-value">{fmt(r.views)} <span className="muted">({r.count} video{r.count > 1 ? 's' : ''})</span></span></li>
      ))}</ul>
    </section>
  );
}

// Views over time of one video.
function Line({ history }) {
  if (history.length < 3) return null;
  const t0 = history[0][0], t1 = history.at(-1)[0], max = Math.max(1, ...history.map((h) => h[1]));
  const pts = history.map(([t, v]) => `${((t - t0) / Math.max(1, t1 - t0)) * 100},${30 - (v / max) * 28}`).join(' ');
  return <svg className="spark" viewBox="0 0 100 32" preserveAspectRatio="none" role="img" aria-label={`Views went from ${history[0][1]} to ${history.at(-1)[1]}`}><polyline points={pts} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg>;
}

const day = (t) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// Total views over time, one line; hover shows the number at that reading.
function Timeline({ points }) {
  const [at, setAt] = useState(null);
  if (points.length < 2) return <p className="muted">The chart appears after numbers have been read twice (every 3 hours while Clipnaut runs).</p>;
  const W = 640, H = 200, L = 46, R = 12, T = 12, B = 26, max = Math.max(1, ...points.map((p) => p.views)), t0 = points[0].t, t1 = points.at(-1).t;
  const x = (t) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R), y = (v) => T + (1 - v / max) * (H - T - B);
  const line = points.map((p) => `${x(p.t).toFixed(1)},${y(p.views).toFixed(1)}`).join(' ');
  const hover = (e) => {
    const box = e.currentTarget.getBoundingClientRect(), t = t0 + (((e.clientX - box.left) / box.width) * W - L) / (W - L - R) * (t1 - t0);
    setAt(points.reduce((b, p) => (Math.abs(p.t - t) < Math.abs(b.t - t) ? p : b)));
  };
  return (
    <div className="views-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Total views went from ${fmt(points[0].views)} to ${fmt(points.at(-1).views)}`} onPointerMove={hover} onPointerLeave={() => setAt(null)}>
        {[0, 0.5, 1].map((k) => <g key={k}><line x1={L} x2={W - R} y1={y(max * k)} y2={y(max * k)} className="grid" /><text x={L - 8} y={y(max * k) + 4} textAnchor="end">{fmt(Math.round(max * k))}</text></g>)}
        <text x={L} y={H - 6}>{day(t0)}</text><text x={W - R} y={H - 6} textAnchor="end">{day(t1)}</text>
        <polygon points={`${L},${y(0)} ${line} ${x(t1)},${y(0)}`} className="area" />
        <polyline points={line} className="stroke" />
        {at && <><line x1={x(at.t)} x2={x(at.t)} y1={T} y2={y(0)} className="cross" /><circle cx={x(at.t)} cy={y(at.views)} r="5" className="dot" /></>}
        <rect x={L} y={T} width={W - L - R} height={H - T - B} fill="transparent" />
      </svg>
      {at && <div className="tip" style={{ left: `${(x(at.t) / W) * 100}%` }}><strong>{fmt(at.views)} views</strong><span>{day(at.t)}</span></div>}
    </div>
  );
}

export default function Results() {
  const [d, setD] = useState(null);
  const [account, setAccount] = useState('');
  const [advice, setAdvice] = useState(null);
  const [sort, setSort] = useState('at');
  const act = useAction(), ai = useAction();
  const q = (a) => (a ? `?account=${encodeURIComponent(a)}` : '');
  useEffect(() => { setAdvice(null); act.run(async () => setD(await api(`/api/results${q(account)}`))); }, [account]);
  if (!d) return act.error ? <ErrorText error={act.error} /> : <p className="muted">Loading…</p>;
  const rows = [...d.rows].sort((a, b) => b[sort] - a[sort]), one = d.channels.find((c) => c.name === account);
  return (
    <>
      <p className="muted">How the videos posted from Clipnaut are doing. Numbers are read every 3 hours while it runs: YouTube from its API, TikTok from each account's public page. Automations that make AI videos learn from the best ones.</p>
      {d.channels.length > 0 && (
        <div className="filters" role="group" aria-label="Channel">
          <button className={`chip-btn ${!account ? 'on' : ''}`} aria-pressed={!account} onClick={() => setAccount('')}>All channels</button>
          {d.channels.map((c) => <button key={c.name} className={`chip-btn ${account === c.name ? 'on' : ''}`} aria-pressed={account === c.name} onClick={() => setAccount(c.name)}>{c.name} <span className="muted">{c.count}</span></button>)}
        </div>
      )}
      <div className="filters">
        <button disabled={act.loading} onClick={() => act.run(async () => setD(await api('/api/results/refresh', { body: { account } })))}><RefreshCw size={15} aria-hidden="true" /> {act.loading ? 'Reading…' : 'Get new numbers'}</button>
        <button className="secondary" disabled={ai.loading || d.rows.length < 3} onClick={() => ai.run(async () => setAdvice(await api('/api/results/advice', { body: { account } })))}><Sparkles size={15} aria-hidden="true" /> {ai.loading ? 'Thinking…' : `What should I change${account ? ' on this channel' : ''}?`}</button>
        {d.last > 0 && <span className="muted">Last read {new Date(d.last).toLocaleString()}</span>}
      </div>
      <ErrorText error={act.error || ai.error} />
      {d.problems.map((p) => <p key={p} className="muted">{p}</p>)}
      {account && <h2>{account}</h2>}
      <div className="scores stagger">
        <Stat label="Videos" value={d.total.videos} /><Stat label="Views" value={fmt(d.total.views)} /><Stat label="Views per video" value={fmt(d.total.videos ? Math.round(d.total.views / d.total.videos) : 0)} />
        <Stat label="Likes + comments per 100 views" value={String(d.engagement)} /><Stat label="Likes" value={fmt(d.total.likes)} /><Stat label="Comments" value={fmt(d.total.comments)} />
      </div>
      {advice && (
        <section className="panel"><h2>What the numbers say{account ? ` for ${account}` : ''}</h2><p>{advice.summary}</p>
          <ul className="list">{advice.tips.map((t) => <li key={t.title}><span><strong>{t.title}.</strong> {t.detail}</span></li>)}</ul>
          <h2>Try these next</h2><div className="idea-list">{advice.ideas.map((i) => <a key={i} className="chip-btn button" href={`#/studio?topic=${encodeURIComponent(i)}`}>{i}</a>)}</div>
        </section>
      )}
      {!d.rows.length && <p className="notice">No numbers yet. They appear after a video is posted from Auto post; press "Get new numbers" to read them now.</p>}
      {d.rows.length > 0 && (
        <>
          <section className="panel"><h2>Total views{one ? '' : ' of all channels'}, over time</h2><Timeline points={d.timeline} /></section>
          <div className="results-grid">
            <section className="panel"><h2>Best videos</h2>
              <ul className="bars">{d.best.map((b) => <li key={b.id + b.account} title={`${b.title}: ${b.views} views`}><a className="bar-name" href={b.url} target="_blank" rel="noreferrer">{b.title}{!account && <span className="muted"> · {b.platform} {b.account}</span>}</a><span className="bar-track" aria-hidden="true"><span className="bar-fill" style={{ width: `${Math.max(2, (b.views / Math.max(1, d.best[0].views)) * 100)}%` }} /></span><span className="bar-value">{fmt(b.views)}</span></li>)}</ul>
            </section>
            {!account && <Bars title="By channel" rows={d.accounts} />}
            <Bars title="By hour posted" rows={d.hours} /><Bars title="By weekday" rows={d.weekdays} /><Bars title="By length" rows={d.lengths} /><Bars title="By kind" rows={d.kinds} /><Bars title="By automation" rows={d.automations} />
          </div>
          <p className="muted">Bars show average views per video. With few videos, differences can be chance.</p>
          <div className="filters"><h2>Videos</h2>{[['at', 'Newest'], ['views', 'Most views'], ['day', 'Hot now'], ['likes', 'Most likes']].map(([k, l]) => <button key={k} className={`chip-btn ${sort === k ? 'on' : ''}`} aria-pressed={sort === k} onClick={() => setSort(k)}>{l}</button>)}</div>
          {rows.map((r) => (
            <section key={r.id + r.account} className="panel result-row">
              <div><a href={r.url} target="_blank" rel="noreferrer">{r.title}</a><p className="muted">{r.platform} {r.account} · {day(r.at)} · {r.kind} · {r.seconds} s</p>{r.warning && <p className="error">{r.warning}</p>}</div>
              <Line history={r.history} />
              <div className="result-nums"><strong>{fmt(r.views)}</strong> <span className="muted">views · {fmt(r.likes)} likes · {fmt(r.comments)} comments</span>{r.day > 0 && <> <span className="pill good">+{fmt(r.day)} in 24 h</span></>}</div>
            </section>
          ))}
        </>
      )}
    </>
  );
}
