import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { api, request } from '../api.js';
import { ErrorText, useAction } from '../ui.jsx';
import Looks from '../Looks.jsx';
import { TikTokOptions } from './Upload.jsx';
import { ClipOptions, StyleEditor, DEFAULT_OPTIONS, LENGTHS, loadStyle, fxBody } from './Shorts.jsx';
import { MadeOptions, DEFAULT_MADE, useStudio } from './Studio.jsx';

const at = (a) => `@${a.username.replace(/^@/, '')}`;
const LABEL = { writing: 'Writing', review: 'Waiting for you', scheduled: 'Scheduled', posting: 'Posting', handoff: 'Waiting for Chrome', posted: 'Posted', error: 'Problem' };
const TONE = { scheduled: 'ok', posting: 'ok', handoff: 'ok', posted: 'good', error: 'bad' };
const local = (ms) => { if (!ms) return ''; const d = new Date(ms); return new Date(ms - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); }; // for <input type="datetime-local">
const nice = (ms) => new Date(ms).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// Accounts to post to. template: no captions or agreements (automations).
function Targets({ v, set, acc, caption = '', template }) {
  const toggle = (id) => { const { [id]: on, ...rest } = v.tt; set({ tt: on ? rest : { ...v.tt, [id]: { privacy: '', caption, comment: false, duet: false, stitch: false, consent: false } } }); };
  return (
    <>
      <fieldset><legend>Post to</legend>
        {acc.youtube.map((c) => <label key={c.id} className="check"><input type="checkbox" checked={v.yt.includes(c.id)} onChange={(e) => set({ yt: e.target.checked ? [...v.yt, c.id] : v.yt.filter((x) => x !== c.id) })} /> YouTube <span className="muted">{c.title}</span></label>)}
        {acc.tiktok.map((a) => <label key={a.id} className="check"><input type="checkbox" checked={!!v.tt[a.id]} onChange={() => toggle(a.id)} /> TikTok <span className="muted">{at(a)}</span></label>)}
        <label>TikTok in my browser <span className="muted">(free, any number of accounts)</span><input value={v.ext} onChange={(e) => set({ ext: e.target.value })} placeholder="@account1, @account2" /></label>
        {v.ext.trim() && <label className="check"><input type="checkbox" checked={v.extAuto} onChange={(e) => set({ extAuto: e.target.checked })} /> <span>Let the extension press Post for me{template ? ' on every video' : ''}. I agree to <a href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" target="_blank" rel="noreferrer">TikTok's Music Usage Confirmation</a> for them, they are not ads, and I know TikTok may limit or ban accounts that post automatically.</span></label>}
        <ErrorText error={acc.error} />
        {!acc.youtube.length && !acc.tiktok.length && <a href="#/settings">Connect an account →</a>}
      </fieldset>
      {v.yt.length > 0 && (
        <div className="row">
          <label>YouTube visibility<select value={v.privacy} onChange={(e) => set({ privacy: e.target.value })}><option value="private">Private</option><option value="unlisted">Unlisted</option><option value="public">Public</option></select></label>
          <label className="check"><input type="checkbox" checked={v.kids} onChange={(e) => set({ kids: e.target.checked })} /> Made for kids</label>
        </div>
      )}
      {acc.tiktok.filter((a) => v.tt[a.id]).map((a) => <TikTokOptions key={a.id} account={a} o={v.tt[a.id]} template={template} set={({ ready, ...patch }) => set((old) => ({ tt: { ...old.tt, [a.id]: { ...old.tt[a.id], ...patch } } }))} />)}
    </>
  );
}

// State object with partial updates: set({a}) or set((old) => ({a})).
function useFields(first) {
  const [v, setV] = useState(first);
  return [v, (patch) => setV((old) => ({ ...old, ...(typeof patch === 'function' ? patch(old) : patch) }))];
}

function Editor({ p, acc, reload, close }) {
  const [v, set] = useFields({ title: p.title || '', description: p.description || '', tags: p.tags || '', thumbPrompt: p.thumbPrompt || '', useThumb: p.useThumb !== false, yt: p.yt, tt: p.tt, ext: (p.ext || []).join(', '), extAuto: !!p.extAuto, privacy: p.privacy, kids: p.kids, when: local(p.at) });
  const act = useAction();
  const f = (k) => (e) => set({ [k]: e.target.value });
  const save = (action) => act.run(async () => {
    await api('/api/posts/edit', { body: { id: p.id, ...v, at: v.when ? +new Date(v.when) : null, action } });
    await reload(); close();
  });
  const total = v.yt.length + Object.keys(v.tt).length + (v.extAuto ? v.ext.split(',').filter((x) => x.trim()).length : 0);
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); save('schedule'); }}>
      {!p.videoGone && <video className="post-preview" src={`/api/posts/video?id=${p.id}`} controls preload="metadata" />}
      <label>Title<input value={v.title} maxLength={100} onChange={f('title')} /></label>
      <label>Description<textarea rows="5" maxLength={5000} value={v.description} onChange={f('description')} /></label>
      <label>Tags<input value={v.tags} onChange={f('tags')} /></label>
      <fieldset><legend>Thumbnail</legend>
        {p.thumbAt && <img className="post-preview" src={`/api/posts/thumb?id=${p.id}&v=${p.thumbAt}`} alt="Thumbnail made by AI" />}
        <label>What it shows<textarea rows="2" value={v.thumbPrompt} onChange={f('thumbPrompt')} /></label>
        <button type="button" className="secondary small" disabled={act.loading || !v.thumbPrompt.trim()} onClick={() => act.run(async () => { await api('/api/posts/thumb', { body: { id: p.id, prompt: v.thumbPrompt } }); await reload(); })}>Make a new one</button>
        {p.thumbAt && <label className="check"><input type="checkbox" checked={v.useThumb} onChange={(e) => set({ useThumb: e.target.checked })} /> Use this thumbnail</label>}
      </fieldset>
      <Targets v={v} set={set} acc={acc} caption={p.caption} />
      <label>When<input type="datetime-local" value={v.when} onChange={f('when')} /></label>
      <ErrorText error={act.error} />
      <div className="row">
        <button disabled={act.loading || !v.when || !total}>Schedule</button>
        <button type="button" disabled={act.loading || !total} onClick={() => confirm(`Post this to ${total} account${total > 1 ? 's' : ''} now?`) && save('now')}>Post now</button>
        <button type="button" className="secondary" disabled={act.loading} onClick={() => save('draft')}>Save for later</button>
        <button type="button" className="secondary" onClick={close}>Close</button>
      </div>
    </form>
  );
}

function Post({ p, acc, reload, open, setOpen }) {
  const act = useAction();
  const names = Object.fromEntries([...acc.youtube.map((c) => [c.id, `YouTube ${c.title}`]), ...acc.tiktok.map((a) => [a.id, `TikTok ${at(a)}`])]);
  const still = ['writing', 'posting'].includes(p.status), editable = ['review', 'scheduled', 'error'].includes(p.status) && p.title;
  const done = Object.entries(p.results);
  return (
    <section className="panel">
      <div className="job-head">
        <h2>{p.title || p.name}</h2>
        <div className="row">
          <span className={`pill ${TONE[p.status] || ''}`}>{LABEL[p.status]}</span>
          {editable && !open && <button className="small" onClick={() => setOpen(p.id)}>{p.status === 'review' ? 'Check and post' : 'Edit'}</button>}
          {['review', 'error'].includes(p.status) && !open && <button className="secondary small" disabled={act.loading} onClick={() => act.run(async () => { await api('/api/posts/rewrite', { body: { id: p.id } }); await reload(); })}>Write again</button>}
          {!still && <button className="secondary small" onClick={() => confirm('Delete this from Clipnaut? Videos already posted stay online.') && act.run(async () => { await api(`/api/posts?id=${p.id}`, { method: 'DELETE' }); await reload(); })}>Delete</button>}
        </div>
      </div>
      {still && <p className="muted" role="status"><span className="spinner" aria-hidden="true" /> {p.step}</p>}
      <p className="muted">{[p.automation && `Automation: ${p.automation}`, p.status === 'scheduled' && p.at && `Posts ${nice(p.at)}`, p.status === 'review' && p.at && `Planned for ${nice(p.at)}`, p.postedAt && `Posted ${nice(p.postedAt)}`].filter(Boolean).join(' · ')}</p>
      {p.note && <p className="muted">{p.note}</p>}
      {p.problems?.length > 0 && p.status !== 'posted' && <p className="notice warn">The quality guard found: {p.problems.join(' ')}</p>}
      <ErrorText error={p.error || act.error} />
      {Object.entries(p.errors).map(([id, e]) => <ErrorText key={id} error={`${names[id] || id.replace(/^ext:/, 'TikTok ')}: ${e}`} />)}
      {p.status !== 'scheduled' && !still && p.ext?.filter((n) => !p.results[`ext:${n}`]).map((n) => (
        <div key={n} className="row"><span>TikTok {n}</span>
          {p.status === 'handoff' ? <span className="muted">{p.claims?.[n] ? 'Chrome is posting it now' : 'Chrome with this account will post it'}</span> : <a className="button small" href={`https://www.tiktok.com/tiktokstudio/upload#growthlab=${p.id}&account=${encodeURIComponent(n)}`} target="_blank" rel="noreferrer">Open in TikTok</a>}
          <button className="secondary small" disabled={act.loading} onClick={() => act.run(async () => { await api('/api/posts/by-hand', { body: { id: p.id, account: n } }); await reload(); })}>I posted it</button></div>
      ))}
      {done.map(([id, r]) => <p key={id} className="muted">{names[id] || id.replace(/^ext:/, 'TikTok ')}: {r.status} {r.url && <a href={r.url} target="_blank" rel="noreferrer">open</a>} {r.note}</p>)}
      {open && editable && <Editor key={p.id} p={p} acc={acc} reload={reload} close={() => setOpen(null)} />}
    </section>
  );
}

const SOURCES = [['ai', 'AI makes original videos about a niche (nothing from other creators)'], ['outlier', 'YouTube: outliers in a niche (far above their channel\'s usual)'], ['popular', 'YouTube: most viewed in a niche'], ['author', 'YouTube: biggest creators in a niche'], ['channels', 'YouTube: channels I choose'], ['clips', 'My own videos from the Shorts page']];
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const when = (a) => `${a.every === 'week' ? a.weekdays.map((d) => WEEK[d]).join(', ') : a.every === 'month' ? `day ${a.monthdays.join(', ')} of the month` : 'every day'} at ${a.times.join(', ')}`;
const what = (a) => (a.source === 'clips' ? `Up to ${a.max} clips from each of your videos` : `${{ outlier: 'Outliers', popular: 'Most viewed', author: 'Biggest creators', channels: 'Channels', ai: 'Original AI videos' }[a.source]}: ${(a.source === 'channels' ? a.channels : a.niche).join(', ')}${a.source === 'ai' ? '' : ` · up to ${a.max} clips per video`}`);

// Buttons that switch numbers in a list on and off.
const Days = ({ label, all, on, set }) => (
  <fieldset><legend>{label}</legend><div className="filters">{all.map(([n, text]) => (
    <button key={n} type="button" className={`chip-btn ${on.includes(n) ? 'on' : ''}`} aria-pressed={on.includes(n)} onClick={() => set(on.includes(n) ? on.filter((x) => x !== n) : [...on, n])}>{text}</button>
  ))}</div></fieldset>
);

function Automation({ a, acc, media, reload, close }) {
  const m = a.make, studio = useStudio();
  const [v, set] = useFields({
    made: { ...DEFAULT_MADE, ...a.made }, ideas: (a.ideas || []).join('\n'),
    name: a.name || 'My automation', on: a.on !== false, source: a.source || 'ai', niche: (a.niche || []).join(', '), channels: (a.channels || []).join(', '), days: a.days || 30, length: a.length || 'medium', maxMinutes: a.maxMinutes || 30, free: a.free !== false,
    every: a.every || 'day', weekdays: a.weekdays || [], monthdays: a.monthdays || [], times: a.times || ['12:00', '18:00'], minScore: a.minScore ?? 50, auto: !!a.auto, yt: a.yt || [], tt: a.tt || {}, ext: (a.ext || []).join(', '), extAuto: !!a.extAuto, privacy: a.privacy || 'private', kids: !!a.kids,
    style: m?.style || loadStyle(),
    opts: m ? { count: a.max, length: `${m.minLen}-${m.maxLen}`, format: m.format, language: m.language, hook: m.hook, banner: m.banner, split: m.under || DEFAULT_OPTIONS.split, fx: { ...DEFAULT_OPTIONS.fx, ...m.fx } } : { ...DEFAULT_OPTIONS, count: 2 },
  });
  const [best, setBest] = useState([]);
  // Hours with at least 2 videos, most views first.
  useEffect(() => { api('/api/results').then((d) => d.rows.length >= 6 && setBest(d.hours.filter((h) => h.count > 1 && h.views > 0).sort((x, y) => y.views - x.views).slice(0, 3)), () => {}); }, []);
  const act = useAction();
  const f = (k) => (e) => set({ [k]: e.target.value });
  const tiktok = Object.keys(v.tt).length > 0, ai = v.source === 'ai', find = v.source !== 'clips';
  const save = () => act.run(async () => {
    const { opts: { count, length, split, fx, ...rest }, style, ...b } = v, [minLen, maxLen] = LENGTHS[length] || LENGTHS['20-45'];
    await api('/api/automations', { body: { ...b, id: a.id, max: count, make: { ...rest, ...(ai && { format: 'crop' }), minLen, maxLen, under: split.id ? split : null, fx: fxBody(fx), style } } });
    await reload(); close();
  });
  return (
    <form className="panel" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="cols shorts-setup">
        <div className="form">
          <h2>1. Videos</h2>
          <label>Name<input value={v.name} maxLength={60} onChange={f('name')} /></label>
          <label>Make clips from<select value={v.source} onChange={f('source')}>{SOURCES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          {!find && <p className="muted">When the Shorts page finishes one of your videos, its best clips are posted. They keep the look you chose there.</p>}
          {find && (
            <>
              {v.source === 'channels' ? <label>Channels (up to 5, with commas)<input value={v.channels} onChange={f('channels')} placeholder="@handle, @another" required /></label>
                : <label>Niche (up to 5, with commas)<input value={v.niche} onChange={f('niche')} placeholder="space facts, ocean mysteries" required /></label>}
              {!ai && <><div className="row">
                <label>Published in the last<select value={v.days} onChange={(e) => set({ days: +e.target.value })}>{[[7, '7 days'], [30, '30 days'], [90, '3 months'], [365, 'Year']].map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select></label>
                <label>Video length<select value={v.length} onChange={(e) => set({ length: e.target.value, maxMinutes: e.target.value === 'long' ? 60 : 20 })}><option value="medium">4–20 minutes</option><option value="long">Over 20 minutes</option></select></label>
                <label>At most (minutes)<input type="number" min={v.length === 'long' ? 21 : 5} max="180" value={v.maxMinutes} onChange={f('maxMinutes')} /></label>
              </div>
              <label className="check"><input type="checkbox" checked={v.free} onChange={(e) => set({ free: e.target.checked })} /> <span>Only videos marked free to reuse (Creative Commons)</span></label>
              <p className="muted">{v.free ? 'The creator is credited in the YouTube description automatically.' : 'Without this, most videos belong to someone else. Posting them without permission can bring copyright strikes and close your channel.'}</p></>}
              {ai && <MadeOptions v={v.made} set={(made) => set({ made })} info={studio.info} packs={studio.packs} />}
              {ai && <label>Next ideas, one per line <span className="muted">(when empty, the AI thinks of 10 new ones and never repeats itself)</span><textarea rows="5" value={v.ideas} onChange={f('ideas')} placeholder="Why Venus spins backwards" /></label>}
              <ClipOptions v={v.opts} set={(opts) => set({ opts })} seconds={media.seconds} banners={media.banners} tracks={studio.tracks} made={ai} languageLabel={ai ? 'Language' : 'Only videos in'} countLabel="Clips per video" counts={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]} />
            </>
          )}
          {!find && <label>Clips per video<input type="number" min="1" max="10" value={v.opts.count} onChange={(e) => set({ opts: { ...v.opts, count: +e.target.value } })} /></label>}
          {!ai && <label>Lowest clip score<input type="number" min="0" max="100" value={v.minScore} onChange={f('minScore')} /></label>}
        </div>
        <div className="form">
          {find && <><h2>2. Subtitles</h2><Looks value={{ style: v.style, opts: v.opts, made: v.made }} use={(p) => set((old) => ({ style: { ...old.style, ...p.style }, opts: { ...old.opts, ...p.opts, count: old.opts.count }, ...(p.made && { made: { ...old.made, ...p.made } }) }))} /><StyleEditor s={v.style} set={(style) => set({ style })} /></>}
          <h2>{find ? '3' : '2'}. When</h2>
          <label>Days<select value={v.every} onChange={f('every')}><option value="day">Every day</option><option value="week">Chosen days of the week</option><option value="month">Chosen days of the month</option></select></label>
          {v.every === 'week' && <Days label="Days of the week" all={[1, 2, 3, 4, 5, 6, 0].map((n) => [n, WEEK[n]])} on={v.weekdays} set={(weekdays) => set({ weekdays })} />}
          {v.every === 'month' && <Days label="Days of the month" all={Array.from({ length: 31 }, (_, i) => [i + 1, i + 1])} on={v.monthdays} set={(monthdays) => set({ monthdays })} />}
          <fieldset><legend>Times: {v.times.length} a day (this PC's clock)</legend>
            {best.length > 0 && <p className="muted">Your best hours so far: {best.map((h) => `${h.name} (${h.views} views on average)`).join(', ')}. <button type="button" className="link" onClick={() => set({ times: best.map((h) => h.name).sort() })}>Use these</button></p>}
            <div className="filters">
              {v.times.map((t, i) => <span key={i} className="row"><input type="time" aria-label={`Time ${i + 1}`} required value={t} onChange={(e) => set({ times: v.times.map((x, j) => (j === i ? e.target.value : x)) })} />{v.times.length > 1 && <button type="button" className="secondary small" aria-label={`Remove time ${i + 1}`} onClick={() => set({ times: v.times.filter((_, j) => j !== i) })}>×</button>}</span>)}
              {v.times.length < 12 && <button type="button" className="secondary small" onClick={() => set({ times: [...v.times, '20:00'] })}>Add a time</button>}
            </div>
          </fieldset>
          <h2>{find ? '4' : '3'}. Accounts</h2>
          <Targets v={v} set={set} acc={acc} template />
          <label className="check"><input type="checkbox" checked={v.auto} onChange={(e) => set({ auto: e.target.checked })} /> Post to YouTube without asking me</label>
          {tiktok && <p className="muted">TikTok accounts ticked above go through Zernio, which makes you confirm that you saw each video, so they wait for one click. To post to TikTok by itself, write the account under "TikTok in my browser" instead.</p>}
          <label className="check"><input type="checkbox" checked={v.on} onChange={(e) => set({ on: e.target.checked })} /> On</label>
        </div>
      </div>
      <ErrorText error={act.error} />
      <div className="row"><button disabled={act.loading}>Save automation</button><button type="button" className="secondary" onClick={close}>Cancel</button></div>
    </form>
  );
}

export default function AutoPost({ params }) {
  const [d, setD] = useState(null);
  const [acc, setAcc] = useState(null);
  const [clips, setClips] = useState([]);
  const [clip, setClip] = useState(params.get('clip') || '');
  const [open, setOpen] = useState(null);
  const [auto, setAuto] = useState(null);
  const [media, setMedia] = useState({ seconds: [], banners: [] });
  const act = useAction();
  const load = () => api('/api/posts').then(setD);
  useEffect(() => {
    act.run(load);
    api('/api/settings').then(async (s) => {
      let tiktok = [], error = '';
      if (s.zernioKey) await api('/api/tiktok/accounts').then((t) => { tiktok = t; }, (e) => { error = e.message; });
      setAcc({ youtube: s.youtubeAccounts, tiktok, error });
    }, (e) => setAcc({ youtube: [], tiktok: [], error: e.message }));
    act.run(async () => { const [b, u] = await Promise.all([api('/api/banners'), api('/api/under')]); setMedia({ banners: b, seconds: u.videos.filter((x) => x.status === 'done') }); });
    api('/api/shorts').then((jobs) => setClips(jobs.flatMap((j) => j.clips.map((c, i) => ({ id: `${j.id}:${i}`, label: `${c.title} (${j.name.slice(0, 30)})`, ready: c.version }))).filter((c) => c.ready)), () => {});
  }, []);
  const busy = d?.posts.some((p) => ['writing', 'posting', 'handoff'].includes(p.status)) || d?.automations.some((a) => a.run);
  useEffect(() => {
    const t = setInterval(() => load().catch(() => {}), busy ? 3000 : 20000); // scheduled posts change on their own
    return () => clearInterval(t);
  }, [busy]);

  const fromClip = () => act.run(async () => { const [job, i] = clip.split(':'); await api('/api/posts', { body: { job, clip: +i } }); setClip(''); await load(); });
  const upload = (f) => act.run(async () => {
    const res = await request(`/api/posts/upload?name=${encodeURIComponent(f.name.replace(/\.[^.]+$/, ''))}`, { method: 'POST', headers: { 'Content-Type': f.type || 'video/mp4' }, body: f });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || `Upload failed (${res.status})`);
    await load();
  });
  if (!d || !acc) return act.error ? <ErrorText error={act.error} /> : <p className="muted">Loading…</p>;
  const groups = [['Needs you', ['review', 'error']], ['Working', ['writing', 'posting', 'handoff']], ['Scheduled', ['scheduled']], ['Posted', ['posted']]];
  return (
    <>
      <p className="muted">AI listens to the video and writes the title, description, tags, TikTok caption and thumbnail. You check it, then post now or pick a time. Scheduled posts go out only while Clipnaut is running on this PC. <a href="#automations" onClick={(e) => { e.preventDefault(); document.getElementById('automations').scrollIntoView({ behavior: 'smooth' }); }}>Automations ↓</a></p>
      <p className="muted">To post to any TikTok account for free, install the <a href="#/settings">browser extension</a> and write the account under "TikTok in my browser".</p>
      <div className="filters">
        <select aria-label="Clip" value={clip} onChange={(e) => setClip(e.target.value)}><option value="">Choose a Shorts clip…</option>{clips.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
        <button disabled={!clip || act.loading} onClick={fromClip}>Write everything with AI</button>
        <label className="button"><Plus size={16} aria-hidden="true" /> Upload a video<input className="sr-only" type="file" accept="video/*" onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) upload(f); }} /></label>
        {act.loading && <span className="muted">Working…</span>}
      </div>
      <ErrorText error={act.error} />
      {groups.map(([name, st]) => {
        const l = d.posts.filter((p) => st.includes(p.status)).sort((a, b) => (name === 'Scheduled' ? a.at - b.at : 0));
        return l.length > 0 && <section key={name}><h2>{name} ({l.length})</h2>{l.map((p) => <Post key={p.id} p={p} acc={acc} reload={load} open={open === p.id} setOpen={setOpen} />)}</section>;
      })}
      <h2 id="automations">Automations</h2>
      <p className="muted">An automation finds long videos, cuts them into clips in your style, writes everything with AI and posts them on your schedule. It starts up to a day before each time. Edit it whenever you like: changes are used from the next video.</p>
      {d.automations.map((a) => (auto?.id === a.id ? <Automation key={a.id} a={a} acc={acc} media={media} reload={load} close={() => setAuto(null)} /> : (
        <section key={a.id} className="panel job-head">
          <div><strong>{a.name}</strong> <span className={`pill ${a.on ? 'good' : ''}`}>{a.on ? 'On' : 'Off'}</span>
            <p className="muted">{what(a)} · {when(a)} · {[a.yt.length && `YouTube ${a.auto ? 'by itself' : 'asks you'}`, a.ext?.length && `TikTok ${a.ext.join(', ')} ${a.extAuto ? 'by itself' : 'asks you'}`, Object.keys(a.tt).length && 'TikTok through Zernio asks you'].filter(Boolean).join(' · ')}</p>
            {a.run && <p className="muted" role="status"><span className="spinner" aria-hidden="true" /> {a.run.title} ({a.run.channel}): {a.step || 'finishing'}</p>}
            <ErrorText error={a.error} /></div>
          <div className="row">
            {a.source !== 'clips' && <button className="small" disabled={!!a.run || act.loading} title="Makes the next video now" onClick={() => act.run(async () => setD(await api('/api/automations/run', { body: { id: a.id } })))}>Make clips now</button>}
            <button className="secondary small" disabled={act.loading} onClick={() => act.run(async () => { await api('/api/automations', { body: { ...a, on: !a.on } }); await load(); })}>{a.on ? 'Turn off' : 'Turn on'}</button>
            <button className="secondary small" onClick={() => setAuto(a)}>Edit</button>
            <button className="secondary small" disabled={act.loading} onClick={() => act.run(async () => { await api('/api/automations', { body: { ...a, id: undefined, name: `${a.name.slice(0, 52)} (copy)`, on: false } }); await load(); })}>Copy</button>
            <button className="secondary small" onClick={() => confirm(`Delete "${a.name}"?`) && act.run(async () => { await api(`/api/automations?id=${a.id}`, { method: 'DELETE' }); await load(); })}>Delete</button></div>
        </section>
      )))}
      {auto && !auto.id ? <Automation a={auto} acc={acc} media={media} reload={load} close={() => setAuto(null)} /> : <button className="secondary" onClick={() => setAuto({})}><Plus size={16} aria-hidden="true" /> New automation</button>}
    </>
  );
}
