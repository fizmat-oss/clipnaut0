import { useEffect, useState } from 'react';
import { api, fmt } from '../api.js';
import { Stat, ErrorText, useAction } from '../ui.jsx';

const when = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '');

function LineChart({ points, label }) {
  const [hover, setHover] = useState(null);
  if (points.length < 2) return null;
  const W = 900, H = 220, L = 50, B = 26, values = points.map((p) => p.value);
  const top = Math.max(1, ...values) * 1.08;
  const x = (i) => L + (i / (points.length - 1)) * (W - L - 14), y = (v) => 8 + (1 - v / top) * (H - B - 8);
  const move = (e) => {
    const r = e.currentTarget.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * W;
    setHover(Math.min(points.length - 1, Math.max(0, Math.round(((px - L) / (W - L - 14)) * (points.length - 1)))));
  };
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} onPointerMove={move} onPointerLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((f) => <g key={f}><line className="grid" x1={L} x2={W - 14} y1={y(top * f)} y2={y(top * f)} /><text x={L - 8} y={y(top * f) + 4} textAnchor="end">{fmt(Math.round(top * f))}</text></g>)}
        {[0, Math.floor((points.length - 1) / 2), points.length - 1].map((i) => <text key={i} x={x(i)} y={H - 6} textAnchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}>{when(points[i].day)}</text>)}
        <polyline className="median" pathLength="1" points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')} />
        {hover !== null && points[hover] && <><line className="cross" x1={x(hover)} x2={x(hover)} y1="8" y2={H - B} /><circle className="dot" cx={x(hover)} cy={y(points[hover].value)} r="4.5" /></>}
      </svg>
      <p className="muted" aria-live="polite">{hover !== null && points[hover] ? `${when(points[hover].day)}: ${points[hover].value.toLocaleString()}` : `${label}. Hover for numbers.`}</p>
      <details><summary className="muted">Show as table</summary><table><tbody>{points.map((p) => <tr key={p.day}><td>{when(p.day)}</td><td>{p.value.toLocaleString()}</td></tr>)}</tbody></table></details>
    </div>
  );
}

function Table({ rows, cols, href }) {
  const [sort, setSort] = useState([cols[0][0], -1]);
  const sorted = [...rows].sort((a, b) => ((a[sort[0]] ?? -1) > (b[sort[0]] ?? -1) ? 1 : -1) * sort[1]);
  return (
    <div className="table-wrap"><table>
      <thead><tr><th>Video</th><th>Posted</th>{cols.map(([k, l]) => <th key={k} aria-sort={sort[0] === k ? (sort[1] < 0 ? 'descending' : 'ascending') : undefined}><button className="th" onClick={() => setSort([k, sort[0] === k ? -sort[1] : -1])}>{l}{sort[0] === k ? (sort[1] < 0 ? ' ↓' : ' ↑') : ''}</button></th>)}</tr></thead>
      <tbody>{sorted.map((r) => (
        <tr key={r.id}><td>{href(r) ? <a className="plain" href={href(r)}>{r.title || '(no caption)'}</a> : r.title || '(no caption)'}</td><td>{when(r.at)}</td>
          {cols.map(([k, , f]) => <td key={k}>{r[k] == null ? '–' : f ? f(r[k]) : fmt(r[k])}</td>)}</tr>
      ))}</tbody>
    </table></div>
  );
}

function useLoad(url) {
  const [s, setS] = useState({});
  useEffect(() => {
    let live = true;
    setS({});
    api(url).then((data) => live && setS({ data }), (e) => live && setS({ error: e.message }));
    return () => { live = false; };
  }, [url]);
  return s;
}
const Wait = ({ s }) => (s.error ? <><ErrorText error={s.error} /><p><a href="#/settings">Open Settings →</a></p></> : !s.data ? <p className="muted" role="status"><span className="spinner" aria-hidden="true" /> Loading…</p> : null);

function YouTube({ days }) {
  const s = useLoad(`/api/analytics/youtube?days=${days}`), d = s.data, t = d?.total;
  return (
    <section>
      <Wait s={s} />
      {d?.problem && <p className="notice warn">{d.problem} {d.link ? <a href={d.link} target="_blank" rel="noreferrer">Turn it on →</a> : <a href="#/settings">Open Settings →</a>}</p>}
      {t && (
        <>
          <div className="scores">
            <Stat label="Views" value={fmt(t.views)} /><Stat label="Watch time (hours)" value={fmt(Math.round((t.estimatedMinutesWatched || 0) / 60))} />
            <Stat label="Avg. view (sec)" value={fmt(t.averageViewDuration)} /><Stat label="Subscribers" value={`${(t.subscribersGained || 0) - (t.subscribersLost || 0) >= 0 ? '+' : ''}${(t.subscribersGained || 0) - (t.subscribersLost || 0)}`} />
            <Stat label="Likes" value={fmt(t.likes)} /><Stat label="Comments" value={fmt(t.comments)} />
          </div>
          <section className="panel"><h2>Views per day</h2><LineChart points={d.daily} label="YouTube views per day" /></section>
        </>
      )}
      {d && <Table rows={d.videos} href={(r) => `#/optimize?id=${r.id}`} cols={[...(t ? [['periodViews', 'Views in period'], ['watched', 'Watched', (n) => `${Math.round(n)}%`]] : []), ['views', 'All views'], ['likes', 'Likes'], ['comments', 'Comments']]} />}
      {t && <p className="muted">YouTube's numbers are a day or two behind.</p>}
    </section>
  );
}

function TikTok({ days }) {
  const [account, setAccount] = useState('');
  const [n, setN] = useState(0);
  const act = useAction();
  const s = useLoad(`/api/analytics/tiktok?days=${days}&account=${account}&n=${n}`), d = s.data, t = d?.period;
  const refresh = () => act.run(async () => { await api('/api/tiktok/sync', { body: { account: d.account.id } }); setN(n + 1); });
  return (
    <section>
      <Wait s={s} />
      {d && !d.accounts.length && <p className="notice">No TikTok account is connected yet. <a href="#/settings">Connect it in Settings →</a></p>}
      {d?.accounts.length > 0 && (
        <>
          <div className="filters">
            {d.accounts.length > 1 ? (
              <select aria-label="TikTok account" value={d.account.id} onChange={(e) => setAccount(e.target.value)}>{d.accounts.map((a) => <option key={a.id} value={a.id}>@{a.username.replace(/^@/, '')}</option>)}</select>
            ) : <strong>@{d.account.username.replace(/^@/, '')}</strong>}
            <button className="secondary" disabled={act.loading} onClick={refresh}>{act.loading ? 'Getting new numbers…' : 'Get new numbers'}</button>
            {d.lastSync && <span className="muted">last checked {new Date(d.lastSync).toLocaleString()}</span>}
          </div>
          <ErrorText error={act.error} />
          <h2>Whole profile, now</h2>
          <div className="scores">
            {[['Followers', d.account.followers], ['Total likes', d.profile.likes], ['Videos', d.profile.videos]].map(([l, v]) => v != null && <Stat key={l} label={l} value={fmt(v)} />)}
          </div>
          <h2>In this period{t && ` (${when(t.from)} – ${when(t.to)})`}</h2>
          {d.problem && <p className="notice warn">TikTok's daily numbers are not available: {d.problem}</p>}
          {t ? (
            <>
              <div className="scores">{[['Views', t.views], ['Likes', t.likes], ['Comments', t.comments], ['Shares', t.shares], ['Profile views', t.profileViews]].map(([l, v]) => <Stat key={l} label={l} value={fmt(v)} />)}</div>
              <section className="panel"><h2>Views per day</h2><LineChart points={t.daily} label="TikTok views per day" /></section>
              <p className="muted">All views your account got on these days, also on older videos. TikTok finishes counting a day 1–2 days later, so the newest days are left out.</p>
            </>
          ) : !d.problem && <p className="muted">TikTok has no daily numbers for this period yet.</p>}
          {d.followers.length > 1 && <section className="panel"><h2>Followers</h2><LineChart points={d.followers} label="TikTok followers per day" /></section>}
          <h2>Videos posted in this period ({d.posts.length})</h2>
          <Table rows={d.posts} href={(r) => r.url} cols={[['views', 'All views'], ['likes', 'Likes'], ['comments', 'Comments'], ['shares', 'Shares'], ['saves', 'Saves'], ['updated', 'Counted at', (x) => new Date(x).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })]]} />
          <p className="muted">Each video's total since it was posted. Older videos are recounted less often: see "Counted at".
            {d.profile.videos > d.tracked && d.oldest && ` Zernio lists ${d.tracked} of your ${d.profile.videos} videos, back to ${when(d.oldest)}; the rest are missing.`}</p>
        </>
      )}
    </section>
  );
}

export default function Analytics() {
  const [tab, setTab] = useState('youtube');
  const [days, setDays] = useState(28);
  return (
    <>
      <div className="filters">
        {[['youtube', 'YouTube'], ['tiktok', 'TikTok']].map(([id, l]) => <button key={id} className={`chip-btn ${tab === id ? 'on' : ''}`} aria-pressed={tab === id} onClick={() => setTab(id)}>{l}</button>)}
        <select aria-label="Period" value={days} onChange={(e) => setDays(+e.target.value)}><option value="7">Last 7 days</option><option value="28">Last 28 days</option><option value="90">Last 90 days</option></select>
      </div>
      {tab === 'youtube' ? <YouTube days={days} /> : <TikTok days={days} />}
    </>
  );
}
