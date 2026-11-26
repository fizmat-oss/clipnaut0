import { useEffect, useRef, useState } from 'react';
import { Undo2, Redo2, ChevronLeft, ChevronRight, Check, X, Plus, History, Globe, Lock, ThumbsUp, MessageCircle, RefreshCw, AlertTriangle } from 'lucide-react';
import { api, fmt, tone } from '../api.js';
import { ErrorText, useAction } from '../ui.jsx';
import { forecast } from '../forecast.js';

const TABS = [['title', 'Title'], ['seo', 'SEO'], ['breakdown', 'Breakdown'], ['preview', 'Preview'], ['overview', 'Overview'], ['comments', 'Comments']];
const CHECKS = [['emotion', 'Sparks curiosity', 40], ['clarity', 'Clear topic', 70], ['reading_age', 'Easy to read', 60], ['length', 'Fits on phones', 60]];
const FIX = {
  emotion: 'Add a number, a question or a strong word so people want to click.',
  clarity: 'Use fewer words, less CAPS and less repeated punctuation.',
  reading_age: 'Use shorter, simpler words.',
  length: 'Aim for 30-60 characters.',
};
const pick = (v) => ({ title: v.title, description: v.description, tags: v.tags });
const same = (a, b) => JSON.stringify(pick(a)) === JSON.stringify(pick(b));
const tagLength = (tags) => tags.reduce((n, t) => n + t.length + (t.includes(' ') ? 2 : 0), 0) + Math.max(0, tags.length - 1);
const isShort = (v) => v.seconds <= 180;
const when = (d) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const context = (v) => ({ videoTitle: v.title, title: v.title, description: v.description.slice(0, 1500), tags: v.tags, kind: isShort(v) ? 'Short' : 'long video' });

// Title score for the text being typed, debounced.
function useScores(titles) {
  const [scores, setScores] = useState({});
  const key = titles.filter(Boolean).join('\n');
  useEffect(() => {
    if (!key) return undefined;
    const t = setTimeout(() => api('/api/title-score', { body: { titles: key.split('\n') } })
      .then((r) => setScores((old) => ({ ...old, ...Object.fromEntries(r.map((s) => [s.title, s])) })), () => {}), 250);
    return () => clearTimeout(t);
  }, [key]);
  return scores;
}

function HistoryButton({ id, onPick, field }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  return (
    <>
      <button type="button" className="icon" aria-label={`Earlier versions of the ${field}`} title="Earlier versions" aria-expanded={!!list}
        onClick={() => (list ? setList(null) : api(`/api/optimize/history?id=${id}`).then(setList, (e) => setError(e.message)))}><History size={17} /></button>
      <ErrorText error={error} />
      {list && (
        <div className="history">
          {list.length ? list.map((h) => (
            <button key={h.at} type="button" className="link-row" onClick={() => { onPick(h); setList(null); }}>
              <span className="muted">{new Date(h.at).toLocaleString()}</span> {(field === 'title' ? h.title : h.description || '(empty)').slice(0, 80)}
            </button>
          )) : <p className="muted">No earlier versions yet. They appear after you save a change here.</p>}
        </div>
      )}
    </>
  );
}

function TitleTab({ v, d, set, ideas, setIdeas }) {
  const [view, setView] = useState('ideas');
  const ai = useAction();
  const scores = useScores([d.title.trim(), ...ideas]);
  const s = scores[d.title.trim()];
  const create = () => ai.run(async () => setIdeas((await api('/api/generate', { body: { kind: 'titles', input: context({ ...v, ...d }) } })).titles.map((t) => t.trim().slice(0, 100))));
  return (
    <>
      <h2>Title</h2>
      <div className="panel edit">
        <div className="row"><textarea rows="2" aria-label="Title" maxLength={100} value={d.title} onChange={(e) => set({ title: e.target.value.replace(/\n/g, ' ') })} />{s && <span className={`pill ${tone(s.overall)}`}>{s.overall}</span>}</div>
        <div className="edit-foot">
          {s && CHECKS.map(([k, l, min]) => <span key={k} className={`check-item ${s[k] >= min ? 'good' : ''}`}>{s[k] >= min ? <Check size={14} aria-label="OK:" /> : <X size={14} aria-label="Needs work:" />} {l}</span>)}
          <span className="muted push">{d.title.length}/100</span>
          <HistoryButton id={v.id} field="title" onPick={(h) => set({ title: h.title })} />
        </div>
      </div>
      <div className="filters">
        {[['ideas', 'Suggestions'], ['feedback', 'Feedback']].map(([id, l]) => <button key={id} className={`chip-btn ${view === id ? 'on' : ''}`} aria-pressed={view === id} onClick={() => setView(id)}>{l}</button>)}
        <button className="secondary push" disabled={ai.loading} onClick={create}><RefreshCw size={15} aria-hidden="true" /> {ai.loading ? 'Writing…' : ideas.length ? 'Write new ones' : 'Suggest titles'}</button>
      </div>
      <ErrorText error={ai.error} />
      {view === 'ideas' ? (
        <div className="suggest">
          {[...ideas].sort((a, b) => (scores[b]?.overall || 0) - (scores[a]?.overall || 0)).map((t) => (
            <button key={t} className={`suggest-row ${t === d.title ? 'on' : ''}`} aria-pressed={t === d.title} onClick={() => set({ title: t })}>{t}{scores[t] && <span className={`pill ${tone(scores[t].overall)}`}>{scores[t].overall}</span>}</button>
          ))}
        </div>
      ) : s && (
        <ul className="list panel">{CHECKS.map(([k, l, min]) => <li key={k}><span><strong>{l}</strong><br /><span className="muted">{s[k] >= min ? 'Looks good.' : FIX[k]}</span></span><span className={`pill ${tone(s[k])}`}>{s[k]}</span></li>)}</ul>
      )}
    </>
  );
}

function SeoTab({ v, d, set }) {
  const [draft, setDraft] = useState('');
  const [tagIdeas, setTagIdeas] = useState([]);
  const [scores, setScores] = useState({});
  const [text, setText] = useState('');
  const desc = useAction(), tags = useAction(), score = useAction();
  const all = [...new Set([...d.tags, ...tagIdeas].map((t) => t.toLowerCase()))];
  const key = all.join('\n');
  useEffect(() => {
    if (key) api('/api/optimize/tag-scores', { body: { tags: key.split('\n'), cachedOnly: true } }).then((r) => setScores((o) => ({ ...o, ...r })), () => {});
  }, [key]);
  const unscored = all.filter((t) => scores[t] === undefined);
  const add = (list) => {
    const next = [...d.tags];
    for (const t of list.map((x) => x.replace(/[<>,"]/g, '').trim()).filter(Boolean)) if (!next.some((x) => x.toLowerCase() === t.toLowerCase()) && tagLength([...next, t]) <= 500) next.push(t);
    set({ tags: next });
  };
  const Num = ({ t }) => { const n = scores[t.toLowerCase()]; return n === undefined ? null : <span className={`n ${tone(n)}`}>{n}</span>; };
  const ideas = tagIdeas.filter((t) => !d.tags.some((x) => x.toLowerCase() === t.toLowerCase()));
  return (
    <>
      <h2>Description</h2>
      <div className="panel edit">
        <textarea rows="9" aria-label="Description" value={d.description} onChange={(e) => set({ description: e.target.value })} />
        <div className="edit-foot"><span className="muted">{d.description.length} of 5000</span><span className="push" /><HistoryButton id={v.id} field="description" onPick={(h) => set({ description: h.description })} /></div>
      </div>
      <button className="secondary" disabled={desc.loading} onClick={() => desc.run(async () => {
        const r = await api('/api/generate', { body: { kind: 'description', input: context({ ...v, ...d }) } });
        setDraft(`${r.description}\n\n${r.hashtags.map((h) => (`#${h.replace(/[#\s]/g, '')}`)).join(' ')}`.replace(/[<>]/g, ''));
      })}>{desc.loading ? 'Writing a description…' : 'Suggest a description'}</button>
      <ErrorText error={desc.error} />
      {draft && <div className="panel suggestion"><pre className="output">{draft}</pre><button className="small" onClick={() => { set({ description: draft }); setDraft(''); }}>Use this</button></div>}

      <h2 className="gap">Tags</h2>
      <div className="panel edit">
        <div className="chips">
          {d.tags.map((t) => <span key={t} className="chip tag"><Num t={t} /> {t} <button className="icon" aria-label={`Remove ${t}`} onClick={() => set({ tags: d.tags.filter((x) => x !== t) })}><X size={14} /></button></span>)}
        </div>
        <input aria-label="Add tags" placeholder="Add tags, separated by commas, then press Enter" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { add(text.split(',')); setText(''); } }} />
        <span className="muted">{tagLength(d.tags)} of 500</span>
      </div>
      <div className="filters">
        <button className="secondary" disabled={tags.loading} onClick={() => tags.run(async () => setTagIdeas((await api('/api/generate', { body: { kind: 'tags', input: context({ ...v, ...d }) } })).tags))}>{tags.loading ? 'Finding tags…' : 'Suggest tags'}</button>
        {ideas.length > 0 && <button className="secondary" onClick={() => add(ideas)}><Plus size={15} aria-hidden="true" /> Add all ({ideas.length})</button>}
        {unscored.length > 0 && (
          <button className="secondary" disabled={score.loading} title="Uses 100 of your 10,000 daily YouTube API units per tag; saved for a day" onClick={() => score.run(async () => {
            for (const t of unscored.slice(0, 5)) { const r = await api('/api/optimize/tag-scores', { body: { tags: [t] } }); setScores((o) => ({ ...o, ...r })); }
          })}>{score.loading ? 'Scoring…' : `Score next ${Math.min(5, unscored.length)} tags (${Math.min(5, unscored.length) * 100} units)`}</button>
        )}
      </div>
      <ErrorText error={tags.error || score.error} />
      <div className="chips">{ideas.map((t) => <button key={t} className="chip tag" onClick={() => add([t])}><Num t={t} /> {t} <Plus size={14} aria-label="add" /></button>)}</div>
    </>
  );
}

// 14-day range: one hue, band = 10th-90th percentile, line = median.
function ForecastChart({ points }) {
  const [hover, setHover] = useState(null);
  const W = 560, H = 200, L = 46, B = 24, max = Math.max(1, points.at(-1).high) * 1.08;
  const x = (day) => L + (day / 14) * (W - L - 12), y = (n) => 8 + (1 - n / max) * (H - B - 8);
  const line = (k) => points.map((p) => `${x(p.day)},${y(p[k])}`).join(' ');
  const move = (e) => {
    const r = e.currentTarget.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * W;
    setHover(points.reduce((a, b) => (Math.abs(x(b.day) - px) < Math.abs(x(a.day) - px) ? b : a)));
  };
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Expected views over 14 days" onPointerMove={move} onPointerLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((f) => <g key={f}><line className="grid" x1={L} x2={W - 12} y1={y(max * f)} y2={y(max * f)} /><text x={L - 8} y={y(max * f) + 4} textAnchor="end">{fmt(Math.round(max * f))}</text></g>)}
        {points.map((p) => <text key={p.day} x={x(p.day)} y={H - 6} textAnchor={p.day === 14 ? 'end' : p.day === 0 ? 'start' : 'middle'}>{p.day === 0 ? 'Now' : p.day === 1 ? '' : `Day ${p.day}`}</text>)}
        <polygon className="band" points={`${line('high')} ${[...points].reverse().map((p) => `${x(p.day)},${y(p.low)}`).join(' ')}`} />
        <polyline className="median" pathLength="1" points={line('mid')} />
        {hover && <><line className="cross" x1={x(hover.day)} x2={x(hover.day)} y1="8" y2={H - B} /><circle className="dot" cx={x(hover.day)} cy={y(hover.mid)} r="4.5" /></>}
      </svg>
      <p className="muted" aria-live="polite">{hover ? `Day ${hover.day}: typically ${fmt(hover.mid)}, range ${fmt(hover.low)}–${fmt(hover.high)}` : 'Line: typical. Shaded: where most of your videos land. Hover for numbers.'}</p>
      <details><summary className="muted">Show as table</summary>
        <table><thead><tr><th>Day</th><th>Low</th><th>Typical</th><th>High</th></tr></thead><tbody>{points.map((p) => <tr key={p.day}><td>{p.day}</td><td>{fmt(p.low)}</td><td>{fmt(p.mid)}</td><td>{fmt(p.high)}</td></tr>)}</tbody></table>
      </details>
    </div>
  );
}

function BreakdownTab({ v, d, videos }) {
  const [tips, setTips] = useState(null);
  const ai = useAction();
  const f = forecast(v, videos);
  const last = f?.points.at(-1);
  return (
    <>
      <h2>Breakdown</h2>
      <div className="breakdown">
        <iframe className={isShort(v) ? 'short' : ''} src={`https://www.youtube-nocookie.com/embed/${v.id}`} title={v.title} allow="encrypted-media; picture-in-picture" allowFullScreen />
        <div>
          <section className="panel">
            <h2>14-day forecast {f && <span className="pill">Based on {f.based} of your {isShort(v) ? 'Shorts' : 'videos'}</span>}</h2>
            {f ? <><p className="big">{fmt(last.low)}–{fmt(last.high)} views</p>{v.views > last.high && <p className="up">Already at {fmt(v.views)}, above your usual range.</p>}<ForecastChart points={f.points} /><p className="muted"><AlertTriangle size={14} aria-hidden="true" /> A rough estimate from your own other uploads. Real views can differ.</p></>
              : <p className="muted">Needs at least 3 of your {isShort(v) ? 'Shorts' : 'long videos'} that are at least a day old.</p>}
          </section>
          <section className="panel">
            <h2>How to improve this {isShort(v) ? 'Short' : 'video'}</h2>
            {tips ? <ul className="ideas">{tips.map((t) => <li key={t.title}><strong>{t.title}</strong><br />{t.detail}</li>)}</ul> : <p className="muted">Advice from the title, description, tags and numbers. The AI does not watch the video.</p>}
            <button className="secondary" disabled={ai.loading} onClick={() => ai.run(async () => setTips((await api('/api/generate', { body: { kind: 'improve', input: { ...context({ ...v, ...d }), seconds: v.seconds, views: v.views, likes: v.likes, comments: v.comments, published: v.publishedAt, channelTypicalViews: last?.mid } } })).tips))}>{ai.loading ? 'Thinking…' : tips ? 'Get new tips' : 'Get tips'}</button>
            <ErrorText error={ai.error} />
          </section>
        </div>
      </div>
    </>
  );
}

function PreviewTab({ v, d }) {
  const meta = `${v.channel} · ${fmt(v.views)} views`;
  return (
    <>
      <h2>Preview</h2>
      <p className="muted">How the title looks in different places on YouTube. Long titles are cut off like on the real site.</p>
      <div className="previews">
        <figure><figcaption className="muted">Phone, home</figcaption><div className="pv home"><img src={v.thumbnail} alt="" /><strong className="clamp2">{d.title}</strong><span className="muted">{meta}</span></div></figure>
        <figure><figcaption className="muted">Search results</figcaption><div className="pv search"><img src={v.thumbnail} alt="" /><div><strong className="clamp2">{d.title}</strong><span className="muted">{meta}</span><span className="muted clamp1">{d.description}</span></div></div></figure>
        <figure><figcaption className="muted">Suggested, beside a video</figcaption><div className="pv side"><img src={v.thumbnail} alt="" /><div><strong className="clamp2">{d.title}</strong><span className="muted">{meta}</span></div></div></figure>
        <figure><figcaption className="muted">Shorts shelf</figcaption><div className="pv shelf"><img src={v.thumbnail} alt="" /><strong className="clamp2">{d.title}</strong></div></figure>
      </div>
    </>
  );
}

function OverviewTab({ v, d }) {
  const s = useScores([d.title.trim()])[d.title.trim()];
  const tl = tagLength(d.tags);
  const tasks = [
    ['Title fits on phones', d.title.length <= 60], ['Title score 60 or more', s && s.overall >= 60],
    ['Description of at least 100 characters', d.description.length >= 100], ['At least 5 tags', d.tags.length >= 5 && tl <= 500], ['Has hashtags', /#\p{L}/u.test(d.title + d.description)],
  ];
  const left = tasks.filter(([, ok]) => !ok).length;
  return (
    <>
      <h2>Overview <span className={`pill ${v.privacy === 'public' ? 'good' : 'ok'}`}>{v.privacy === 'public' ? <Globe size={13} aria-hidden="true" /> : <Lock size={13} aria-hidden="true" />} {v.privacy}</span></h2>
      <div className="cols even">
        <section className="panel"><h2>Tasks <span className={`pill ${left ? 'ok' : 'good'}`}>{left ? `${left} to do` : 'All good'}</span></h2>
          <ul className="list">{tasks.map(([l, ok]) => <li key={l} className={ok ? 'done' : ''}><span>{ok ? <Check size={15} aria-label="Done:" /> : <X size={15} aria-label="To do:" />} {l}</span></li>)}</ul></section>
        <section className="panel"><h2>Viewers</h2>
          <p>{fmt(v.views)} views</p><p><ThumbsUp size={15} aria-hidden="true" /> {fmt(v.likes)} likes</p><p><MessageCircle size={15} aria-hidden="true" /> {fmt(v.comments)} comments</p>
          <p className="muted">Published {when(v.publishedAt)}. Click rate (CTR) and A/B tests are only in YouTube Studio.</p></section>
      </div>
    </>
  );
}

function Comment({ c, v }) {
  const [text, setText] = useState(null);
  const [sent, setSent] = useState(false);
  const act = useAction();
  return (
    <li className="comment">
      <div><strong>{c.author}</strong> <span className="muted">{when(c.at)} · {fmt(c.likes)} likes · {c.replies} replies</span><p>{c.text}</p>
        {sent ? <p className="up">Reply posted.</p> : text === null ? (
          <p className="actions"><button className="link" onClick={() => setText('')}>Reply</button>
            <button className="link" disabled={act.loading} onClick={() => act.run(async () => setText((await api('/api/generate', { body: { kind: 'reply', input: { videoTitle: v.title, comment: c.text } } })).reply))}>{act.loading ? 'Writing…' : 'Draft with AI'}</button></p>
        ) : (
          <><textarea rows="3" aria-label={`Reply to ${c.author}`} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
            <p className="actions"><button className="small" disabled={act.loading || !text.trim()} onClick={() => act.run(async () => { await api('/api/optimize/reply', { body: { id: c.id, text } }); setSent(true); })}>{act.loading ? 'Posting…' : 'Post reply'}</button><button className="link" onClick={() => setText(null)}>Cancel</button></p></>
        )}
        <ErrorText error={act.error} /></div>
    </li>
  );
}

function CommentsTab({ v }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api(`/api/optimize/comments?id=${v.id}`).then(setList, (e) => setError(e.message)); }, [v.id]);
  return <><h2>Comments</h2><ErrorText error={error} />{!list && !error && <p className="muted">Loading…</p>}{list && (list.length ? <ul className="list panel">{list.map((c) => <Comment key={c.id} c={c} v={v} />)}</ul> : <p className="muted">No comments on this video (or comments are off).</p>)}</>;
}

function Studio({ v, videos, onSaved, onDirty }) {
  const [tab, setTab] = useState('title');
  const [hist, setHist] = useState({ list: [pick(v)], i: 0 });
  const [ideas, setIdeas] = useState([]);
  const [saved, setSaved] = useState(false);
  const lastSet = useRef({ key: '', at: 0 });
  const save = useAction();
  const d = hist.list[hist.i];
  const dirty = !same(d, v);
  useEffect(() => { onDirty(dirty); }, [dirty]);
  const score = useScores([d.title.trim()])[d.title.trim()];

  // Typing in one field merges into one undo step.
  const set = (patch) => {
    setSaved(false);
    const key = Object.keys(patch).join(), now = Date.now(), merge = key === lastSet.current.key && now - lastSet.current.at < 1000;
    lastSet.current = { key, at: now };
    setHist((h) => {
      const list = [...h.list.slice(0, merge && h.i > 0 ? h.i : h.i + 1), { ...h.list[h.i], ...patch }];
      return { list, i: list.length - 1 };
    });
  };
  const step = (n) => { lastSet.current.key = ''; setHist((h) => ({ ...h, i: h.i + n })); };
  const props = { v, d, set, videos };
  return (
    <>
      <div className="studio-bar">
        <nav className="utabs" aria-label="Optimize">{TABS.map(([id, l]) => <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>{l}{id === 'title' && score && <span className={`pill ${tone(score.overall)}`}>{score.overall}</span>}</button>)}</nav>
        <div className="row">
          <button className="icon" aria-label="Undo" disabled={hist.i === 0} onClick={() => step(-1)}><Undo2 size={18} /></button>
          <button className="icon" aria-label="Redo" disabled={hist.i === hist.list.length - 1} onClick={() => step(1)}><Redo2 size={18} /></button>
          <button disabled={!dirty || save.loading} onClick={() => save.run(async () => { onSaved(await api('/api/optimize/save', { body: { id: v.id, ...d } })); setSaved(true); })}>{save.loading ? 'Saving…' : 'Save to YouTube'}</button>
        </div>
      </div>
      <ErrorText error={save.error} />
      {saved && !dirty && <p className="notice" role="status">Saved to YouTube.</p>}
      <div className="studio">
        <div>
          {tab === 'title' && <TitleTab {...props} ideas={ideas} setIdeas={setIdeas} />}
          {tab === 'seo' && <SeoTab {...props} />}
          {tab === 'breakdown' && <BreakdownTab {...props} />}
          {tab === 'preview' && <PreviewTab {...props} />}
          {tab === 'overview' && <OverviewTab {...props} />}
          {tab === 'comments' && <CommentsTab {...props} />}
        </div>
        <aside className={isShort(v) ? 'short' : ''}><img src={v.thumbnail} alt="" /><strong>{d.title}</strong><p className="muted">{fmt(v.views)} views · {when(v.publishedAt)}</p></aside>
      </div>
    </>
  );
}

export default function Optimize({ params }) {
  const [videos, setVideos] = useState(null);
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);
  const [id, setId] = useState(params.get('id'));
  useEffect(() => { api('/api/optimize/videos').then(setVideos, (e) => setError(e.message)); }, []);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => e.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [dirty]);
  if (error) return <><ErrorText error={error} /><p><a href="#/settings">Open Settings →</a></p></>;
  if (!videos) return <p className="muted" role="status"><span className="spinner" aria-hidden="true" /> Loading your videos…</p>;
  if (!videos.length) return <p className="muted">This channel has no videos yet.</p>;
  const i = Math.max(0, videos.findIndex((v) => v.id === id)), v = videos[i];
  const open = (n) => { if (videos[n] && n !== i && (!dirty || confirm('Discard unsaved changes to this video?'))) { setDirty(false); setId(videos[n].id); } };
  const strip = Math.max(0, Math.min(i - 2, videos.length - 5));
  return (
    <>
      <div className="strip">
        <button className="icon" aria-label="Previous video" disabled={i === 0} onClick={() => open(i - 1)}><ChevronLeft size={18} /></button>
        {videos.slice(strip, strip + 5).map((x, n) => <button key={x.id} className={`strip-item ${x.id === v.id ? 'on' : ''}`} aria-label={x.title} aria-current={x.id === v.id ? 'true' : undefined} title={x.title} onClick={() => open(strip + n)}><img src={x.thumbnail} alt="" /></button>)}
        <button className="icon" aria-label="Next video" disabled={i === videos.length - 1} onClick={() => open(i + 1)}><ChevronRight size={18} /></button>
        <span className="muted"><strong>{i + 1}</strong> of {videos.length}</span>
      </div>
      <Studio key={v.id} v={v} videos={videos} onDirty={setDirty} onSaved={(patch) => setVideos((all) => all.map((x) => (x.id === v.id ? { ...x, ...patch } : x)))} />
    </>
  );
}
