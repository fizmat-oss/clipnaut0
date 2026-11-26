import { useEffect, useState } from 'react';
import { api, fmt } from '../api.js';
import { Score, Stat, SearchForm, VideoList, ErrorText, useAction } from '../ui.jsx';

export default function Keywords({ params }) {
  const q = params.get('q') || '';
  const [data, setData] = useState(null);
  const { loading, error, run } = useAction();

  useEffect(() => {
    if (q) run(async () => setData(await api(`/api/keywords?q=${encodeURIComponent(q)}`)));
  }, [q]);

  const go = (term) => { location.hash = `#/keywords?q=${encodeURIComponent(term)}`; };

  return (
    <>
      <SearchForm label="Keyword" placeholder="Search a keyword, e.g. minecraft speedrun" initial={q} loading={loading} onSubmit={go} />
      <ErrorText error={error} />
      {data && (
        <>
          <section className="scores" aria-label={`Scores for ${data.term}`}>
            <Score label="Overall" value={data.stats.overall} />
            <Score label="Search volume" value={data.stats.volume} />
            <Score label="Competition" value={data.stats.competition} invert />
            <Stat label="Est. monthly searches" value={`~${fmt(data.stats.estimated_monthly_search)}`} />
          </section>
          <p className="actions">
            <a href={`#/ai-tools?topic=${encodeURIComponent(data.term)}`}>Write titles for “{data.term}” →</a>
            <a href={`#/outliers?q=${encodeURIComponent(data.term)}`}>Find outlier videos →</a>
          </p>
          <div className="cols">
            <section className="panel">
              <h2>Related keywords</h2>
              {data.related.length ? (
                <ul className="related">
                  {data.related.map((r) => (
                    <li key={r.term}><button className="link" onClick={() => go(r.term)}>{r.term}</button><span>{r.count}</span></li>
                  ))}
                </ul>
              ) : <p className="muted">No tags found on top results.</p>}
            </section>
            <section className="panel">
              <h2>Top ranking videos</h2>
              <VideoList videos={data.videos} />
            </section>
          </div>
        </>
      )}
    </>
  );
}
