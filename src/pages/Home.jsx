import { useEffect, useState } from 'react';
import { Scissors, ImagePlus, Upload, Telescope, Clapperboard, CalendarClock } from 'lucide-react';
import { api, fmt } from '../api.js';
import { Stat } from '../ui.jsx';
import Control from '../Control.jsx';

const ACTIONS = [['studio', 'Make an AI video', 'Original, from just a topic', Clapperboard], ['shorts', 'Make Shorts', 'Cut a long video into clips', Scissors], ['upload', 'Post a video', 'YouTube and TikTok', Upload], ['thumbnails', 'Make a thumbnail', 'AI images in seconds', ImagePlus],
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

export default function Home() {
  const yt = useLoad('/api/analytics/youtube?days=28'), tt = useLoad('/api/analytics/tiktok?days=28'), shorts = useLoad('/api/shorts');
  const h = new Date().getHours(), sum = (l, k) => l.reduce((n, x) => n + (x[k] || 0), 0);
  const clips = (shorts.data || []).flatMap((j) => j.clips.map((c, i) => ({ ...c, job: j, i }))).filter((c) => c.version).sort((a, b) => b.version - a.version).slice(0, 5);
  const busy = (shorts.data || []).find((j) => !['done', 'error'].includes(j.status));
  const best = yt.data?.videos?.length ? [...yt.data.videos].sort((a, b) => b.views - a.views)[0] : null;
  return (
    <>
      <div className="home-hero"><h2>{h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'} 👋</h2><p>What are we making today?</p></div>
      <Control />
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
