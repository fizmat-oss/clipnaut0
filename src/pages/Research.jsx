import { useEffect, useState } from 'react';
import { Sparkles, Search, Play, Smartphone, Users, Image, TrendingUp, ArrowRight, Gem, Star } from 'lucide-react';
import { api, fmt, tone } from '../api.js';
import { SearchForm, ErrorText } from '../ui.jsx';

const TABS = [['for-you', 'For you', Sparkles], ['keywords', 'Keywords', Search], ['videos', 'Videos', Play], ['shorts', 'Shorts', Smartphone], ['channels', 'Channels', Users], ['thumbnails', 'Thumbnails', Image]];
const level = (c) => (c >= 65 ? 'High' : c >= 45 ? 'Medium' : 'Low');
const heat = (x) => (x >= 10 ? 'hot' : x >= 5 ? 'warm' : x >= 2 ? 'cool' : 'flat');
const ago = (d) => {
  const n = Math.floor((Date.now() - Date.parse(d)) / 86400000);
  return n < 1 ? 'today' : n < 30 ? `${n} d ago` : n < 365 ? `${Math.floor(n / 30)} mo ago` : `${Math.floor(n / 365)} y ago`;
};

// Loads when url changes; url null = not needed yet (each search costs YouTube quota).
function useApi(url) {
  const [state, setState] = useState({});
  useEffect(() => {
    if (!url) return undefined;
    let live = true;
    setState({ loading: true });
    api(url).then((data) => live && setState({ data }), (e) => live && setState({ error: e.message }));
    return () => { live = false; };
  }, [url]);
  return state;
}

const Status = ({ s, empty }) => (s.loading ? <p className="muted" role="status"><span className="spinner" aria-hidden="true" /> Loading…</p>
  : s.error ? <ErrorText error={s.error} /> : s.data && !s.data.length ? <p className="muted">{empty}</p> : null);

function useSaved() {
  const [saved, setSaved] = useState(() => { try { return JSON.parse(localStorage.getItem('savedKeywords')) || []; } catch { return []; } });
  const toggle = (row) => {
    const next = saved.some((r) => r.term === row.term) ? saved.filter((r) => r.term !== row.term) : [...saved, row];
    setSaved(next);
    try { localStorage.setItem('savedKeywords', JSON.stringify(next)); } catch { /* private mode */ }
  };
  return [saved, toggle];
}

const COLS = [['term', 'Keyword'], ['estimated_monthly_search', 'Est. searches / month'], ['competition', 'Competition'], ['overall', 'Score'], ['momentum', 'Fresh interest'], ['words', 'Words']];
function KeywordTable({ rows, sortBy = 'overall', columns, saved, toggle }) {
  const [sort, setSort] = useState([sortBy, -1]);
  const cols = COLS.filter(([k]) => !columns || columns.includes(k));
  const val = (r, k) => (k === 'words' ? r.term.split(' ').length : r[k]);
  const sorted = [...rows].sort((a, b) => (val(a, sort[0]) > val(b, sort[0]) ? 1 : -1) * sort[1]);
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th><span className="sr-only">Save</span></th>{cols.map(([k, l]) => (
          <th key={k} aria-sort={sort[0] === k ? (sort[1] < 0 ? 'descending' : 'ascending') : undefined}>
            <button className="th" onClick={() => setSort([k, sort[0] === k ? -sort[1] : -1])}>{l}{sort[0] === k ? (sort[1] < 0 ? ' ↓' : ' ↑') : ''}</button>
          </th>))}</tr></thead>
        <tbody>
          {sorted.map((r) => {
            const on = saved.some((x) => x.term === r.term);
            return (
              <tr key={r.term}>
                <td><button className="icon" aria-pressed={on} aria-label={`Save ${r.term}`} onClick={() => toggle(r)}><Star size={16} fill={on ? 'currentColor' : 'none'} /></button></td>
                {cols.map(([k]) => (
                  <td key={k}>{k === 'term' ? <a className="plain" href={`#/keywords?q=${encodeURIComponent(r.term)}`}>{r.term}</a>
                    : k === 'estimated_monthly_search' ? `~${fmt(r[k])}`
                      : k === 'competition' ? level(r[k])
                        : k === 'overall' ? <span className={`pill ${tone(r[k])}`}>{r[k]}</span>
                          : k === 'momentum' ? <span className={r[k] >= 50 ? 'up' : 'muted'}>{r[k] >= 50 && '↗ '}{r[k]}%</span> : val(r, k)}</td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function VideoCards({ videos, tall, thumbs }) {
  return (
    <div className={`cards ${tall ? 'tall' : ''}`}>
      {videos.map((v) => (
        <article key={v.id} className="card">
          <a href={tall ? `https://www.youtube.com/shorts/${v.id}` : `https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer">
            <img src={v.thumbnail} alt="" loading="lazy" />
            <div className="card-badges"><span className={`badge ${heat(v.breakout)}`}>{v.breakout}x</span><span className="badge flat">{fmt(v.vph)} VPH</span></div>
            <strong>{v.title}</strong>
          </a>
          <p className="muted">{v.channel} · {fmt(v.subscribers)} subs<br />{fmt(v.views)} views · {ago(v.publishedAt)}</p>
          {thumbs && <a className="small-link" href={`#/thumbnails?title=${encodeURIComponent(v.title)}`}>Make one like this topic →</a>}
        </article>
      ))}
    </div>
  );
}

function Videos({ s, tall, thumbs }) {
  const [f, setF] = useState({ gems: false, views: 0, breakout: 0, vph: 0, subs: 0, sort: 'breakout' });
  const set = (k) => (e) => setF({ ...f, [k]: k === 'sort' ? e.target.value : +e.target.value });
  const list = (s.data || [])
    .filter((v) => v.views >= f.views && v.breakout >= f.breakout && v.vph >= f.vph && (!f.subs || v.subscribers <= f.subs) && (!f.gems || (v.breakout >= 3 && v.subscribers < 100000)))
    .sort((a, b) => (f.sort === 'publishedAt' ? Date.parse(b.publishedAt) - Date.parse(a.publishedAt) : b[f.sort] - a[f.sort]));
  const Pick = ({ k, label, options }) => (
    <select aria-label={label} value={f[k]} onChange={set(k)}><option value="0">{label}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
  );
  return (
    <>
      <div className="filters">
        <button className={f.gems ? '' : 'secondary'} aria-pressed={f.gems} title="Small channels with a breakout video" onClick={() => setF({ ...f, gems: !f.gems })}><Gem size={15} aria-hidden="true" /> Gems</button>
        {Pick({ k: 'views', label: 'Views', options: [[1e3, '1K+ views'], [1e4, '10K+ views'], [1e5, '100K+ views'], [1e6, '1M+ views']] })}
        {Pick({ k: 'breakout', label: 'Breakout', options: [[2, '2x+'], [5, '5x+'], [10, '10x+']] })}
        {Pick({ k: 'vph', label: 'Views per hour', options: [[1, '1+ VPH'], [10, '10+ VPH'], [100, '100+ VPH']] })}
        {Pick({ k: 'subs', label: 'Subscribers', options: [[1e4, 'Under 10K subs'], [1e5, 'Under 100K subs'], [1e6, 'Under 1M subs']] })}
        <select aria-label="Sort" value={f.sort} onChange={set('sort')}>
          <option value="breakout">Sort: breakout</option><option value="views">Sort: views</option><option value="vph">Sort: views per hour</option><option value="publishedAt">Sort: newest</option>
        </select>
      </div>
      <Status s={s} empty="Nothing found for this topic and period." />
      {s.data?.length > 0 && !list.length && <p className="muted">No videos match these filters.</p>}
      <VideoCards videos={list} tall={tall} thumbs={thumbs} />
    </>
  );
}

const ChannelCards = ({ list }) => (
  <div className="channel-cards">
    {list.map((c) => (
      <a key={c.id} className="panel channel-card" href={`#/channel?q=${c.id}`}>
        {c.thumbnail && <img src={c.thumbnail} alt="" width="48" height="48" />}
        <div><strong>{c.title}</strong><div className="muted">{fmt(c.subscribers)} subscribers · best video {c.best}x</div></div>
      </a>
    ))}
  </div>
);

function Section({ title, icon: Icon, tab, go, children }) {
  return (
    <section className="research-section">
      <div className="job-head"><h2><Icon size={18} aria-hidden="true" /> {title}</h2><button className="link" onClick={() => go({ tab })}>Show all <ArrowRight size={14} aria-hidden="true" /></button></div>
      {children}
    </section>
  );
}

export default function Research({ params }) {
  const tab = TABS.some(([t]) => t === params.get('tab')) ? params.get('tab') : 'for-you';
  const q = params.get('q') || '';
  const days = params.get('days') || '90';
  const [saved, toggle] = useSaved();
  const [kwView, setKwView] = useState('you');
  const [gems, setGems] = useState(false);
  const go = (p) => { location.hash = `#/research?${new URLSearchParams({ tab, q, days, t: params.get('t') || '', ...p })}`; };

  const topics = useApi(`/api/research/topics?q=${encodeURIComponent(q)}`);
  const list = topics.data?.topics || [];
  const topic = list.includes(params.get('t')) ? params.get('t') : list[0];
  const enc = topic && encodeURIComponent(topic);
  const on = (...t) => topic && t.includes(tab);
  const kw = useApi(on('for-you', 'keywords') ? `/api/research/keywords?topics=${encodeURIComponent(list.join('|'))}` : null);
  const videos = useApi(on('for-you', 'videos', 'thumbnails') ? `/api/research/videos?q=${enc}&kind=video&days=${days}` : null);
  const shorts = useApi(on('for-you', 'shorts') ? `/api/research/videos?q=${enc}&kind=short&days=${days}` : null);
  const channels = useApi(on('for-you', 'channels') ? `/api/research/channels?q=${enc}&days=${days}` : null);
  const rows = kwView === 'saved' ? saved : (kw.data || []);

  return (
    <>
      <SearchForm label="Research topic" placeholder="Type any topic, or leave it to your channel" initial={q} loading={topics.loading} onSubmit={(x) => go({ q: x, t: '' })}>
        {q && <button type="button" className="secondary" onClick={() => go({ q: '', t: '' })}>My channel</button>}
      </SearchForm>
      <nav className="utabs" aria-label="Research">
        {TABS.map(([id, label, Icon]) => <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => go({ tab: id })}><Icon size={17} aria-hidden="true" /> {label}</button>)}
      </nav>
      {topics.loading && <p className="muted" role="status"><span className="spinner" aria-hidden="true" /> Finding topics for {q || 'your channel'}…</p>}
      <ErrorText error={topics.error} />
      {list.length > 0 && tab !== 'keywords' && (
        <div className="filters">
          <span className="muted">{q ? 'Topics:' : `Topics for ${topics.data.source}:`}</span>
          {list.map((t) => <button key={t} className={`chip-btn ${t === topic ? 'on' : ''}`} aria-pressed={t === topic} onClick={() => go({ t })}>{t}</button>)}
          <select aria-label="Published within" value={days} onChange={(e) => go({ days: e.target.value })}>
            <option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last year</option>
          </select>
        </div>
      )}

      {topic && tab === 'for-you' && (
        <>
          <Section title="Keywords for you" icon={Search} tab="keywords" go={go}>
            <Status s={kw} /> {kw.data && <KeywordTable rows={kw.data.slice(0, 5)} columns={['term', 'estimated_monthly_search', 'overall']} saved={saved} toggle={toggle} />}
          </Section>
          <Section title="Breakout videos" icon={Play} tab="videos" go={go}><Status s={videos} empty="Nothing found for this topic and period." /><VideoCards videos={(videos.data || []).slice(0, 4)} /></Section>
          <Section title="Rising keywords" icon={TrendingUp} tab="keywords" go={go}>
            {kw.data && <KeywordTable rows={kw.data.filter((r) => r.momentum > 0)} sortBy="momentum" columns={['term', 'estimated_monthly_search', 'momentum']} saved={saved} toggle={toggle} />}
          </Section>
          <Section title="Breakout Shorts" icon={Smartphone} tab="shorts" go={go}><Status s={shorts} empty="Nothing found for this topic and period." /><VideoCards videos={(shorts.data || []).slice(0, 5)} tall /></Section>
          <Section title="Rising channels" icon={Users} tab="channels" go={go}><Status s={channels} empty="No smaller channels found." /><ChannelCards list={(channels.data || []).slice(0, 6)} /></Section>
        </>
      )}
      {topic && tab === 'keywords' && (
        <>
          <div className="filters">
            {[['you', 'For you'], ['rising', 'Rising'], ['saved', `Saved (${saved.length})`]].map(([id, l]) => <button key={id} className={`chip-btn ${kwView === id ? 'on' : ''}`} aria-pressed={kwView === id} onClick={() => setKwView(id)}>{l}</button>)}
            <button className={gems ? '' : 'secondary'} aria-pressed={gems} title="Good score, beatable competition" onClick={() => setGems(!gems)}><Gem size={15} aria-hidden="true" /> Gems</button>
          </div>
          {kwView !== 'saved' && <Status s={kw} />}
          {rows.length ? <KeywordTable key={kwView} rows={rows.filter((r) => (kwView !== 'rising' || r.momentum > 0) && (!gems || (r.overall >= 50 && r.competition < 65)))} sortBy={kwView === 'rising' ? 'momentum' : 'overall'} saved={saved} toggle={toggle} />
            : kwView === 'saved' && <p className="muted">Star a keyword to save it here.</p>}
          {kwView !== 'saved' && kw.data && (
            <section className="research-section"><h2>Related ideas</h2>
              <div className="chips">{[...new Set(kw.data.flatMap((r) => r.related))].map((t) => <a key={t} className="chip plain" href={`#/keywords?q=${encodeURIComponent(t)}`}>{t}</a>)}</div>
            </section>
          )}
          <p className="muted">Search numbers are Clipnaut's estimates from top results. "Fresh interest" is the share of current views going to videos under 30 days old. YouTube does not publish search volume.</p>
        </>
      )}
      {topic && tab === 'videos' && <Videos s={videos} />}
      {topic && tab === 'shorts' && <Videos s={shorts} tall />}
      {topic && tab === 'thumbnails' && <Videos s={videos} thumbs />}
      {topic && tab === 'channels' && <><Status s={channels} empty="No smaller channels found." /><ChannelCards list={channels.data || []} /></>}
    </>
  );
}
