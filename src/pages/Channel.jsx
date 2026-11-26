import { useEffect, useState } from 'react';
import { api, fmt } from '../api.js';
import { Stat, SearchForm, VideoList, ErrorText, useAction } from '../ui.jsx';

export default function Channel({ params }) {
  const q = params.get('q') || '';
  const mine = params.get('mine') === '1';
  const [data, setData] = useState(null);
  const [ideas, setIdeas] = useState(null);
  const { loading, error, run } = useAction();
  const ai = useAction();

  useEffect(() => {
    if (q || mine) run(async () => setData(await api(mine ? '/api/channel?mine=1' : `/api/channel?q=${encodeURIComponent(q)}`)));
  }, [q, mine]);

  const getIdeas = () => ai.run(async () => setIdeas((await api('/api/generate', {
    body: { kind: 'ideas', input: { channel: data.title, description: data.description.slice(0, 500), recentVideos: data.videos.map((v) => ({ title: v.title, views: v.views })) } },
  })).ideas));

  return (
    <>
      <SearchForm label="Channel" placeholder="@handle, channel link, or name" initial={q} loading={loading}
        onSubmit={(t) => { location.hash = `#/channel?q=${encodeURIComponent(t)}`; }}>
        <a className="button secondary" href="#/channel?mine=1">My channel</a>
      </SearchForm>
      <ErrorText error={error} />
      {data && (
        <>
          <header className="channel-head">
            {data.thumbnail && <img src={data.thumbnail} alt="" width="64" height="64" />}
            <div>
              <h2><a href={`https://www.youtube.com/channel/${data.id}`} target="_blank" rel="noreferrer">{data.title}</a></h2>
              <div className="muted">{data.handle} {data.country && `· ${data.country}`} · since {data.createdAt.slice(0, 4)}</div>
            </div>
          </header>
          <section className="scores">
            <Stat label="Subscribers" value={fmt(data.subscribers)} />
            <Stat label="Total views" value={fmt(data.views)} />
            <Stat label="Videos" value={fmt(data.videoCount)} />
            <Stat label="Avg views (last 20)" value={fmt(data.recentAvgViews)} />
          </section>
          <div className="cols">
            <section className="panel">
              <h2>Video ideas</h2>
              <p className="muted">AI ideas based on what this channel's recent videos are about and which did best.</p>
              <button disabled={ai.loading} onClick={getIdeas}>{ai.loading ? 'Thinking…' : 'Get 10 video ideas'}</button>
              <ErrorText error={ai.error} />
              {ideas && (
                <ol className="ideas">
                  {ideas.map((i) => (
                    <li key={i.title}>
                      <strong>{i.title}</strong>
                      <div className="muted">{i.why}</div>
                      <a href={`#/keywords?q=${encodeURIComponent(i.keyword)}`}>Research “{i.keyword}” →</a>
                    </li>
                  ))}
                </ol>
              )}
            </section>
            <section className="panel">
              <h2>Recent videos</h2>
              <VideoList videos={data.videos} extra={(v) => (
                <span className={`pill ${v.vsRecentAvg >= 1.5 ? 'good' : v.vsRecentAvg >= 0.7 ? 'ok' : 'bad'}`}>{v.vsRecentAvg}× recent average</span>
              )} />
            </section>
          </div>
        </>
      )}
    </>
  );
}
