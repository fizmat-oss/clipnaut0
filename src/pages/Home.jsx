import { useEffect, useState } from 'react';
import { Scissors, Radar, Upload, Telescope, Clapperboard, CalendarClock, Flame, Send, Trophy, Lightbulb } from 'lucide-react';
import { api, fmt } from '../api.js';
import { Stat, CountUp } from '../ui.jsx';
import Control from '../Control.jsx';

const ACTIONS = [['studio', 'Make an AI video', 'Original, from just a topic', Clapperboard], ['shorts', 'Make Shorts', 'Cut a long video into clips', Scissors], ['upload', 'Post a video', 'YouTube and TikTok', Upload], ['trends', 'Trending ideas', 'What people read about today', Radar],
  ['research', 'Find ideas', 'Breakout videos and keywords', Telescope], ['autopost', 'Automate it', 'Videos made and posted daily', CalendarClock]];

function useLoad(url) {
  const [s, setS] = useState({});
  useEffect(() => { let live = true; api(url).then((data) => live && setS({ data }), (e) => live && setS({ error: e.message })); return () => { live = false; }; }, [url]);
  return s;
}

// One platform's numbers: placeholder boxes while loading, the reason when there is nothing.
function Numbers({ title, s, stats, more }) {
  return (
    <section className="home-block">
      <div className="job-head"><h2>{title}</h2><a href="#/analytics">{more} →</a></div>
      {s.error ? <p className="muted">{s.error} <a href="#/settings">Settings →</a></p>
        : <div className="scores stagger">{s.data ? stats(s.data).map(([l, v]) => <Stat key={l} label={l} value={v} />) : [1, 2, 3, 4].map((i) => <div key={i} className="score skeleton" aria-hidden="true" />)}</div>}
    </section>
  );
}

// The last day at a glance: views won, what went out, the streak, the next goal and tips from the numbers.
function Recap() {
  const [d, setD] = useState(null);
  useEffect(() => { api('/api/recap').then(setD, () => {}); }, []); // the control room reports a server that is down
  if (!d || (!d.posts && !d.total)) return null; // nothing posted yet
  const change = d.before ? Math.round((100 * (d.views - d.before)) / d.before) : null;
  return (
    <section className="recap" aria-label="Last 24 hours">
      <div className="recap-big">
        <span className="recap-num"><CountUp value={`+${fmt(d.views)}`} /></span>
        <span>views in the last 24 hours</span>
        {change !== null && <span className={`recap-change ${change >= 0 ? 'up' : 'down'}`}>{change >= 0 ? '▲' : '▼'} {Math.abs(change)}% compared with the day before</span>}
      </div>
      <ul className="recap-facts">
        <li><Flame size={16} aria-hidden="true" /><span><strong>{d.streak}</strong> day{d.streak === 1 ? '' : 's'} in a row with a post</span></li>
        <li><Send size={16} aria-hidden="true" /><span><strong>{d.posted.length}</strong> posted{d.made > 0 && <> and <strong>{d.made}</strong> made</>} in the last 24 hours</span></li>
        {d.best && <li><Trophy size={16} aria-hidden="true" /><span>Most new views: <a href={d.best.url} target="_blank" rel="noreferrer">{d.best.title}</a> (+{fmt(d.best.views)})</span></li>}
      </ul>
      <div className="recap-goal">
        <div className="job-head"><span>Next goal: <strong>{fmt(d.goal)} views</strong></span><span className="muted">{fmt(d.total)} of {fmt(d.goal)} · {d.progress}%</span></div>
        <div className="bar-track" role="progressbar" aria-label="Views towards the next goal" aria-valuenow={d.progress} aria-valuemin={0} aria-valuemax={100}><span className="bar-fill" style={{ width: `${d.progress}%` }} /></div>
      </div>
      {d.insights.length > 0 && <ul className="tips">{d.insights.map((t) => <li key={t.text}><Lightbulb size={16} aria-hidden="true" /><span>{t.text} {t.href && <a href={t.href}>{t.label} →</a>}</span></li>)}</ul>}
    </section>
  );
}

// The top ideas of the Trend radar (made once a day); nothing while they load, or without a niche.
function Hot() {
  const [d, setD] = useState(null);
  useEffect(() => { api(`/api/radar?niche=${encodeURIComponent(localStorage.getItem('radarNiche') || '')}`).then(setD, () => {}); }, []);
  if (!d?.ideas.length) return null;
  return (
    <section className="home-block">
      <div className="job-head"><h2>Hot today for {d.niche}</h2><a href={`#/trends?niche=${encodeURIComponent(d.niche)}`}>All ideas →</a></div>
      <div className="idea-list">{d.ideas.slice(0, 3).map((i) => <a key={i.topic} className="button chip-btn" href={`#/studio?topic=${encodeURIComponent(i.topic)}`}><Radar size={15} aria-hidden="true" /> {i.topic}</a>)}</div>
    </section>
  );
}

export default function Home() {
  const yt = useLoad('/api/analytics/youtube?days=28'), tt = useLoad('/api/analytics/tiktok?days=28'), shorts = useLoad('/api/shorts');
  const h = new Date().getHours(), sum = (l, k) => l.reduce((n, x) => n + (x[k] || 0), 0);
  const clips = (shorts.data || []).flatMap((j) => j.clips.map((c, i) => ({ ...c, job: j, i }))).filter((c) => c.version).sort((a, b) => b.version - a.version).slice(0, 5);
  const busy = (shorts.data || []).find((j) => !['done', 'error'].includes(j.status));
  const best = yt.data?.videos?.length ? [...yt.data.videos].sort((a, b) => b.views - a.views)[0] : null;
  return (
    <>
      <div className="home-hero"><h2>{h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'} 👋</h2><p>What are we making today?</p></div>
      <Recap />
      <Control />
      <Hot />
      <div className="actions-grid stagger">
        {ACTIONS.map(([id, l, d, Icon]) => <a key={id} href={`#/${id}`} className="action-card"><span className="action-icon"><Icon size={20} aria-hidden="true" /></span><span><strong>{l}</strong><span className="muted">{d}</span></span></a>)}
      </div>
      {busy && <p className="notice" role="status"><span className="spinner" aria-hidden="true" /> {busy.name}: {busy.step} {busy.progress} <a href="#/shorts">Open →</a></p>}
      <Numbers title="YouTube, last 28 days" more="All numbers" s={yt} stats={(d) => (d.total
        ? [['Views', fmt(d.total.views)], ['Watch hours', fmt(Math.round((d.total.estimatedMinutesWatched || 0) / 60))], ['New subscribers', `+${d.total.subscribersGained || 0}`], ['Likes', fmt(d.total.likes)]]
        : [['Views', fmt(sum(d.videos, 'views'))], ['Likes', fmt(sum(d.videos, 'likes'))], ['Comments', fmt(sum(d.videos, 'comments'))], ['Videos', d.videos.length]])} />
      {best && <p className="muted">Your most viewed recent video: <a href={`#/optimize?id=${best.id}`}>{best.title}</a> ({fmt(best.views)} views)</p>}
      <Numbers title="TikTok, last 28 days" more="All numbers" s={tt} stats={(d) => (d.account ? [['Followers', fmt(d.account.followers)], ['Views', fmt(sum(d.posts, 'views'))], ['Likes', fmt(sum(d.posts, 'likes'))], ['Posts', d.posts.length]] : [['Accounts', 0]])} />
      {clips.length > 0 && (
        <section className="home-block">
          <div className="job-head"><h2>Latest clips</h2><a href="#/shorts">All clips →</a></div>
          <div className="cards tall stagger">
            {clips.map((c) => <article key={c.job.id + c.i} className="card"><video className="clip-thumb" src={`/api/shorts/file?id=${c.job.id}&clip=${c.i}&v=${c.version}#t=0.5`} muted loop playsInline preload="metadata" onPointerEnter={(e) => e.currentTarget.play().catch(() => {})} onPointerLeave={(e) => e.currentTarget.pause()} /><strong>{c.title}</strong><a className="small-link" href={`#/upload?clip=${c.job.id}:${c.i}&title=${encodeURIComponent(`${c.title.slice(0, 90)} #Shorts`)}`}>Post →</a></article>)}
          </div>
        </section>
      )}
    </>
  );
}
