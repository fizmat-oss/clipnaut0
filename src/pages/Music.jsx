import { useEffect, useState } from 'react';
import { Plus, Sparkles } from 'lucide-react';
import { api, request } from '../api.js';
import { ErrorText, useAction } from '../ui.jsx';

export default function Music() {
  const [d, setD] = useState(null);
  const act = useAction();
  const load = () => api('/api/music').then(setD);
  useEffect(() => { act.run(load); }, []);
  const working = d?.tracks.some((x) => x.status === 'working');
  useEffect(() => {
    if (!working) return undefined;
    const t = setInterval(() => load().catch(() => {}), 2500);
    return () => clearInterval(t);
  }, [working]);
  const upload = (f) => act.run(async () => {
    const res = await request(`/api/music?name=${encodeURIComponent(f.name.replace(/\.[^.]+$/, ''))}`, { method: 'POST', headers: { 'Content-Type': f.type || 'audio/mpeg' }, body: f });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || `Upload failed (${res.status})`);
    await load();
  });
  return (
    <>
      <p className="muted">Music for clips and AI videos. It gets quieter while someone speaks. Make an original track (never the same twice, no copyright claims), or upload your own (only music you may use).</p>
      <div className="filters">
        <label className="button"><Plus size={16} aria-hidden="true" /> Upload music<input className="sr-only" type="file" accept="audio/*" onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) upload(f); }} /></label>
        {Object.entries(d?.moods || {}).map(([k, l]) => <button key={k} className="secondary" disabled={act.loading} onClick={() => act.run(async () => { await api('/api/music/generate', { body: { mood: k } }); await load(); })}><Sparkles size={15} aria-hidden="true" /> {l}</button>)}
      </div>
      <ErrorText error={act.error} />
      {d && !d.tracks.length && <p className="muted">Nothing here yet. Press one of the buttons above; a track takes about 10 seconds.</p>}
      <div className="cards stagger">
        {d?.tracks.map((x) => (
          <article key={x.id} className="card music-card">
            <strong>{x.name}</strong>
            {x.status === 'done' ? <audio controls loop preload="none" src={`/api/music/media?id=${x.id}`} /> : <span className={x.status === 'error' ? 'error' : 'muted'} role="status">{x.status === 'error' ? x.error : 'Composing…'}</span>}
            <div className="job-head"><span className="muted">{x.duration ? `${Math.round(x.duration)} s loop` : ''}</span>{x.status !== 'working' && <button className="secondary small" onClick={() => confirm(`Delete "${x.name}"?`) && act.run(async () => { await api(`/api/music?id=${x.id}`, { method: 'DELETE' }); await load(); })}>Delete</button>}</div>
          </article>
        ))}
      </div>
    </>
  );
}
