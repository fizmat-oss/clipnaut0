import { useEffect, useState } from 'react';
import { CircleCheck, CircleAlert, Circle, Clock, Bot } from 'lucide-react';
import { api } from './api.js';
import { ErrorText } from './ui.jsx';

const ago = (ms) => (ms < 90000 ? 'just now' : ms < 3600000 ? `${Math.round(ms / 60000)} min ago` : ms < 86400000 ? `${Math.round(ms / 3600000)} h ago` : `${Math.round(ms / 86400000)} days ago`);
const until = (ms) => (ms < 0 ? 'now' : ms < 3600000 ? `in ${Math.max(1, Math.round(ms / 60000))} min` : ms < 86400000 ? `in ${Math.floor(ms / 3600000)} h ${Math.round((ms % 3600000) / 60000)} min` : `in ${Math.round(ms / 86400000)} days`);
const when = (ms) => new Date(ms).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });

// ok: true = fine, false = needs fixing, null = optional and off.
const Light = ({ ok, label, detail }) => { const Icon = ok ? CircleCheck : ok === null ? Circle : CircleAlert; return <li className={`light ${ok ? 'good' : ok === null ? '' : 'bad'}`}><Icon size={17} aria-hidden="true" /><span><strong>{label}</strong><span className="muted">{detail}</span></span></li>; };

// The control room on Home: is everything running, what is next, what needs the user.
export default function Control() {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const load = () => api('/api/control').then((x) => { setD(x); setError(''); }, (e) => setError(e.message));
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, []);
  if (!d) return error ? <ErrorText error={error} /> : <section className="panel skeleton control-wait" aria-hidden="true" />;
  const bad = d.problems.filter((p) => p.level === 'bad'), on = d.automations.filter((a) => a.on);
  return (
    <section className="control" aria-label="Control room">
      <div className={`control-head ${bad.length ? 'bad' : 'good'}`}>
        <h2>{bad.length ? `${bad.length} thing${bad.length > 1 ? 's' : ''} to fix` : 'Everything is running'}</h2>
        <p className="muted">{on.length} automation{on.length === 1 ? '' : 's'} on · {d.today} posted today · {d.next.length ? `next post ${until(d.next[0].at - d.now)}` : 'nothing scheduled'}</p>
      </div>
      <ErrorText error={error} />
      {d.problems.length > 0 && <ul className="control-list">{d.problems.map((p) => <li key={p.id} className={p.level}>{p.link ? <a href={p.link}>{p.text}</a> : p.text}</li>)}</ul>}
      <div className="control-grid">
        <ul className="lights">
          <Light ok={d.voice} label="VoiceStudio" detail={d.voice ? 'open' : 'closed'} />
          <Light ok={d.ai} label="AI" detail={d.ai ? 'key saved' : 'add a key in Settings'} />
          <Light ok={d.youtube > 0} label="YouTube" detail={`${d.youtube} channel${d.youtube === 1 ? '' : 's'}`} />
          {d.seen.length ? d.seen.map((s) => <Light key={s.account} ok={d.now - s.at < 240000 && !s.old} label={`Chrome ${s.account}`} detail={s.old ? 'old extension: reload it' : `answered ${ago(d.now - s.at)}`} />) : <Light ok={false} label="Chrome extension" detail="not seen since Clipnaut started" />}
          <Light ok={d.disk > 5e9} label="Disk" detail={`${(d.disk / 1e9).toFixed(0)} GB free`} />
          {d.tools && <Light ok={d.tools.ffmpeg && d.tools.ytdlp} label="FFmpeg, yt-dlp" detail={d.tools.ffmpeg && d.tools.ytdlp ? 'installed' : `missing: ${[!d.tools.ffmpeg && 'FFmpeg', !d.tools.ytdlp && 'yt-dlp'].filter(Boolean).join(', ')}`} />}
          <Light ok={d.awake || null} label="Keep PC awake" detail={d.awake ? 'on' : 'off (Settings)'} />
        </ul>
        <div>
          <h3><Clock size={16} aria-hidden="true" /> Next posts</h3>
          {d.next.length ? <ol className="next-posts">{d.next.map((p) => <li key={p.id}><strong>{when(p.at)}</strong> <span>{p.title}</span> <span className="muted">{[p.yt && 'YouTube', ...p.tiktok].filter(Boolean).join(', ')}</span></li>)}</ol> : <p className="muted">Nothing scheduled.</p>}
          <a href="#/calendar">Calendar →</a>
        </div>
        <div>
          <h3><Bot size={16} aria-hidden="true" /> Automations</h3>
          {d.automations.length ? <ul className="next-posts">{d.automations.map((a) => <li key={a.id}><strong>{a.name}</strong> <span className="muted">{!a.on ? 'off' : a.step || (a.next ? `next free time ${when(a.next)}` : '')}</span></li>)}</ul> : <p className="muted">None yet.</p>}
          {d.job && <p className="muted" role="status"><span className="spinner" aria-hidden="true" /> {d.job.name}: {d.job.step} {d.job.progress}</p>}
          <a href="#/autopost">Auto post →</a>
        </div>
      </div>
    </section>
  );
}
