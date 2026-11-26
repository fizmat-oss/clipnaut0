import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { api } from '../api.js';
import { ErrorText, useAction } from '../ui.jsx';

const DAY = 86400000;
const TONE = { scheduled: 'ok', handoff: 'ok', posting: 'ok', posted: 'good', error: 'bad' };
const LABEL = { review: 'waits for you', scheduled: 'scheduled', handoff: 'Chrome is posting', posting: 'posting', posted: 'posted', error: 'problem', writing: 'being written' };
const start = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }; // Monday
const plus = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const time = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

export default function Calendar() {
  const [d, setD] = useState(null);
  const [from, setFrom] = useState(() => start(Date.now()));
  const [over, setOver] = useState(null);
  const [picked, setPicked] = useState(null);
  const act = useAction();
  const load = () => api('/api/calendar').then(setD);
  useEffect(() => { act.run(load); const t = setInterval(() => load().catch(() => {}), 30000); return () => clearInterval(t); }, []);
  // Dropped on a day: same time of day, unless that is already past.
  const drop = (id, day) => act.run(async () => {
    const p = d.posts.find((x) => x.id === id), at = new Date(day), old = new Date(p.at);
    at.setHours(old.getHours(), old.getMinutes(), 0, 0);
    await api('/api/posts/move', { body: { id, at: +at } });
    await load();
  });
  const setTime = (p, v) => act.run(async () => { await api('/api/posts/move', { body: { id: p.id, at: +new Date(v) } }); setPicked(null); await load(); });
  const local = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  if (!d) return act.error ? <ErrorText error={act.error} /> : <p className="muted">Loading…</p>;
  const days = Array.from({ length: 14 }, (_, i) => plus(from, i)), today = new Date().toDateString();
  return (
    <>
      <p className="muted">Everything planned and posted. Drag a post to another day, or press it to change its time. Dashed boxes are free times your automations will fill by themselves.</p>
      <div className="filters">
        <button className="secondary small" aria-label="Earlier" onClick={() => setFrom(plus(from, -7))}><ChevronLeft size={16} /></button>
        <button className="secondary small" onClick={() => setFrom(start(Date.now()))}>Today</button>
        <button className="secondary small" aria-label="Later" onClick={() => setFrom(plus(from, 7))}><ChevronRight size={16} /></button>
        <strong>{days[0].toLocaleDateString(undefined, { day: 'numeric', month: 'long' })} – {days[13].toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}</strong>
      </div>
      <ErrorText error={act.error} />
      <div className="calendar">
        {days.map((day) => {
          const a = +day, b = +plus(day, 1), posts = d.posts.filter((p) => p.at >= a && p.at < b).sort((x, y) => x.at - y.at), free = d.slots.filter((s) => s.at >= a && s.at < b);
          return (
            <section key={a} className={`cal-day ${day.toDateString() === today ? 'today' : ''} ${over === a ? 'over' : ''} ${b < Date.now() ? 'past' : ''}`} aria-label={day.toDateString()}
              onDragOver={(e) => { if (b > Date.now()) { e.preventDefault(); setOver(a); } }} onDragLeave={() => setOver(null)} onDrop={(e) => { e.preventDefault(); setOver(null); drop(e.dataTransfer.getData('text/plain'), day); }}>
              <h3>{day.toLocaleDateString(undefined, { weekday: 'short' })} <span>{day.getDate()}</span></h3>
              {posts.map((p) => {
                const can = ['review', 'scheduled'].includes(p.status);
                return (
                  <article key={p.id} className={`cal-post ${TONE[p.status] || ''}`} draggable={can} onDragStart={(e) => e.dataTransfer.setData('text/plain', p.id)}>
                    <button className="link" onClick={() => setPicked(picked === p.id ? null : p.id)} aria-expanded={picked === p.id}><strong>{time(p.at)}</strong> {p.title}</button>
                    <span className="muted">{[p.yt && 'YouTube', p.tt && 'TikTok', ...p.ext].filter(Boolean).join(', ')} · {LABEL[p.status]}</span>
                    {picked === p.id && (
                      <div className="cal-edit">
                        {can && <label>New time<input type="datetime-local" defaultValue={local(p.at)} onBlur={(e) => e.target.value && +new Date(e.target.value) !== Math.floor(p.at / 60000) * 60000 && setTime(p, e.target.value)} /></label>}
                        <a href="#/autopost">Open in Auto post →</a>
                      </div>
                    )}
                  </article>
                );
              })}
              {free.map((s) => <p key={s.at + s.id} className="cal-free">{time(s.at)} {s.name}</p>)}
            </section>
          );
        })}
      </div>
    </>
  );
}
