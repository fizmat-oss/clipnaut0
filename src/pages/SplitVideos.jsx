import { useEffect, useState } from 'react';
import { Plus, Sparkles } from 'lucide-react';
import { api, request } from '../api.js';
import { ErrorText, useAction } from '../ui.jsx';

export default function SplitVideos() {
  const [list, setList] = useState(null);
  const [kinds, setKinds] = useState({});
  const act = useAction();
  const load = () => api('/api/under').then((d) => { setList(d.videos); setKinds(d.kinds); });
  useEffect(() => { act.run(load); }, []);
  const working = list?.some((x) => x.status === 'working');
  useEffect(() => {
    if (!working) return undefined;
    const t = setInterval(() => load().catch(() => {}), 3000); // the next try reports a lasting problem
    return () => clearInterval(t);
  }, [working]);

  const upload = (f) => act.run(async () => {
    const res = await request(`/api/under?name=${encodeURIComponent(f.name.replace(/\.[^.]+$/, ''))}`, { method: 'POST', headers: { 'Content-Type': f.type || 'video/mp4' }, body: f });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || `Upload failed (${res.status})`);
    await load();
  });

  return (
    <>
      <p className="muted">Videos for the other half of a split-screen clip. Make an original one here, or upload your own (only footage you may use). Then choose it in the <a href="#/shorts">Shorts maker</a>.</p>
      <div className="filters">
        <label className="button"><Plus size={16} aria-hidden="true" /> Upload video<input className="sr-only" type="file" accept="video/*" onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) upload(f); }} /></label>
        {Object.entries(kinds).map(([k, l]) => <button key={k} className="secondary" disabled={act.loading} onClick={() => act.run(async () => { await api('/api/under/generate', { body: { kind: k } }); await load(); })}><Sparkles size={15} aria-hidden="true" /> {l}</button>)}
        {act.loading && <span className="muted">Working…</span>}
      </div>
      <ErrorText error={act.error} />
      {list && !list.length && <p className="muted">Nothing here yet. Press one of the buttons above to make a 60-second video.</p>}
      <div className="cards stagger">
        {list?.map((x) => (
          <article key={x.id} className="card">
            {x.status === 'done' ? <video className="split-video" src={`/api/under/media?id=${x.id}`} controls loop preload="metadata" /> : <div className="split-video skeleton" role="status"><span>{x.status === 'working' ? 'Making it… about a minute' : x.error}</span></div>}
            <div className="job-head"><strong>{x.name}</strong>{x.status !== 'working' && <button className="secondary small" onClick={() => confirm(`Delete "${x.name}"?`) && act.run(async () => { await api(`/api/under?id=${x.id}`, { method: 'DELETE' }); await load(); })}>Delete</button>}</div>
          </article>
        ))}
      </div>
    </>
  );
}
