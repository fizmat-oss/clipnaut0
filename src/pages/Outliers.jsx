import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { SearchForm, VideoList, ErrorText, useAction } from '../ui.jsx';

export default function Outliers({ params }) {
  const q = params.get('q') || '';
  const days = params.get('days') || '30';
  const [data, setData] = useState(null);
  const { loading, error, run } = useAction();

  useEffect(() => {
    if (q) run(async () => setData(await api(`/api/outliers?q=${encodeURIComponent(q)}&days=${days}`)));
  }, [q, days]);

  const go = (term, d = days) => { location.hash = `#/outliers?q=${encodeURIComponent(term)}&days=${d}`; };

  return (
    <>
      <p className="muted">Videos that got far more views than their channel usually gets. A sign the topic or packaging works.</p>
      <SearchForm label="Topic" placeholder="Topic, e.g. home workout" initial={q} loading={loading} onSubmit={(t) => go(t)}>
        <label className="sr-only" htmlFor="days">Published within</label>
        <select id="days" value={days} onChange={(e) => q && go(q, e.target.value)}>
          <option value="7">Last 7 days</option><option value="30">Last 30 days</option>
          <option value="90">Last 90 days</option><option value="365">Last year</option>
        </select>
      </SearchForm>
      <ErrorText error={error} />
      {data && (data.videos.length ? (
        <section className="panel">
          <VideoList videos={data.videos} extra={(v) => (
            <span className={`pill ${v.breakout >= 3 ? 'good' : v.breakout >= 1 ? 'ok' : 'bad'}`}>{v.breakout}× channel average</span>
          )} />
        </section>
      ) : <p className="muted">No videos found for that period.</p>)}
    </>
  );
}
