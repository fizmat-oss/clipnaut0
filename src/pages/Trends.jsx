import { useEffect, useState } from 'react';
import { Clapperboard, Plus, Check, TrendingUp, CalendarDays, Newspaper, ExternalLink } from 'lucide-react';
import { api, fmt } from '../api.js';
import { SearchForm, ErrorText, useAction } from '../ui.jsx';

const KINDS = { trending: [TrendingUp, (i) => `Trending: ${fmt(i.views)} reads in a day`], news: [Newspaper, () => 'In the news'], 'on this day': [CalendarDays, (i) => `On this day in ${i.year}`] };
const studio = (topic) => `#/studio?topic=${encodeURIComponent(topic)}`;

// Trend radar: what people read about right now, picked for a niche by the AI, as ideas for videos.
export default function Trends({ params }) {
  const [niche, setNiche] = useState(params.get('niche') || localStorage.getItem('radarNiche') || '');
  const [autos, setAutos] = useState([]);
  const [target, setTarget] = useState('');
  const [added, setAdded] = useState([]);
  const [data, setData] = useState(null);
  const { loading, error, run } = useAction();
  const add = useAction();
  const find = (n) => { localStorage.setItem('radarNiche', n); setNiche(n); setData(null); run(async () => setData(await api(`/api/radar?niche=${encodeURIComponent(n)}`))); };
  useEffect(() => {
    api('/api/posts').then((d) => d.automations, () => []).then((automations) => {
      const ai = automations.filter((a) => a.source === 'ai');
      setAutos(ai);
      setTarget(ai[0]?.id || '');
      const n = niche || automations.find((a) => a.niche?.length)?.niche[0]; // the niche of an automation, the first time
      if (n) find(n);
    });
  }, []);
  const toAuto = (topic) => add.run(async () => { await api('/api/automations/idea', { body: { id: target, idea: topic } }); setAdded((l) => [...l, topic]); });

  return (
    <>
      <p className="muted">What people read about right now on Wikipedia (trending, news, this day in history), picked for your niche by the AI. New every day: a timely video gets found more. Automations that make AI videos use these ideas first by themselves.</p>
      <SearchForm key={niche} label="Niche" placeholder="Your niche, e.g. space facts" initial={niche} loading={loading} onSubmit={find}>
        {autos.length > 1 && (
          <label className="row"><span className="muted">Add to</span>
            <select value={target} onChange={(e) => setTarget(e.target.value)}>{autos.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          </label>
        )}
      </SearchForm>
      <ErrorText error={error || add.error} />
      {loading && <p className="muted" role="status"><span className="spinner" aria-hidden="true" /> Reading today's trends and picking ideas for "{niche}"…</p>}
      {data && (data.ideas.length ? (
        <div className="trends stagger">
          {data.ideas.map((i) => {
            const [Icon, label] = KINDS[i.kind] || KINDS.trending;
            return (
              <article key={i.topic} className="panel trend">
                <span className="trend-kind"><Icon size={14} aria-hidden="true" />{label(i)}</span>
                <h3>{i.topic}</h3>
                <p className="muted">{i.why}</p>
                <div className="row">
                  <a className="button small" href={studio(i.topic)}><Clapperboard size={15} aria-hidden="true" /> Make the video</a>
                  {target && <button type="button" className="secondary small" disabled={add.loading || added.includes(i.topic)} onClick={() => toAuto(i.topic)}>{added.includes(i.topic) ? <><Check size={15} aria-hidden="true" /> Next in line</> : <><Plus size={15} aria-hidden="true" /> Add to automation</>}</button>}
                </div>
                {i.url && <a className="small-link" href={i.url} target="_blank" rel="noreferrer">Wikipedia: {i.title} <ExternalLink size={12} aria-hidden="true" /></a>}
              </article>
            );
          })}
        </div>
      ) : (
        <section className="panel">
          <h2>Nothing about "{data.niche}" is trending today</h2>
          <p className="muted">Try a wider niche, or make a video about what people read most right now:</p>
          <ul className="next-posts">{data.top.map((t) => <li key={t.title}><a href={studio(t.title)}>{t.title}</a> <span className="muted">{fmt(t.views)} reads in a day{t.about ? ` · ${t.about}` : ''}</span></li>)}</ul>
        </section>
      ))}
    </>
  );
}
