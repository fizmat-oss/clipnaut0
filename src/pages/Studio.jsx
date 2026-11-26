import { useEffect, useState } from 'react';
import { Sparkles, Lightbulb } from 'lucide-react';
import { api } from '../api.js';
import { ErrorText, useAction } from '../ui.jsx';
import Looks from '../Looks.jsx';
import { ClipOptions, StyleEditor, DEFAULT_OPTIONS, loadStyle, Job, ACTIVE, fxBody } from './Shorts.jsx';

export const DEFAULT_MADE = { seconds: 40, tone: 'curious', look: 'cinematic', pictures: 'ai', voice: 'deep', facts: true, whoosh: true };
const TONES = { curious: 'Curious', dramatic: 'Dramatic', calm: 'Calm documentary', funny: 'Funny', scary: 'Scary' };

// Voice, pictures and tone of an AI video. Used here and in Auto post.
export function MadeOptions({ v, set, info, packs }) {
  const f = (k) => (e) => set({ ...v, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <>
      <div className="row">
        <label>Length: {v.seconds} s<input type="range" min="15" max="90" step="5" value={v.seconds} onChange={(e) => set({ ...v, seconds: +e.target.value })} /></label>
        <label>Tone<select value={v.tone} onChange={f('tone')}>{(info?.tones || []).map((t) => <option key={t} value={t}>{TONES[t] || t}</option>)}</select></label>
      </div>
      <div className="row">
        <label>Voice<select value={v.voice} onChange={f('voice')}>
          {Object.entries(info?.voices || {}).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          {packs.map((p) => <option key={p.id} value={`pack:${p.id}`}>My voice: {p.name}</option>)}
          <option value="windows">Windows voice (fast, robotic)</option>
        </select></label>
        <label>Pictures<select value={v.pictures} onChange={f('pictures')}><option value="ai">Made by AI</option><option value="nasa">Real NASA photos, AI for the rest (space)</option></select></label>
        <label>AI picture style<select value={v.look} onChange={f('look')}>{Object.entries(info?.looks || {}).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      </div>
      <label className="check"><input type="checkbox" checked={v.facts} onChange={f('facts')} /> Take the facts from Wikipedia and check them</label>
      <label className="check"><input type="checkbox" checked={v.whoosh} onChange={f('whoosh')} /> Whoosh sound when the picture changes</label>
    </>
  );
}

export function useStudio() {
  const [x, setX] = useState({ info: null, packs: [], banners: [], seconds: [], tracks: [] });
  useEffect(() => {
    const put = (k, p) => p.then((d) => setX((o) => ({ ...o, [k]: d })), () => {});
    put('info', api('/api/studio')); put('packs', api('/api/voices/packs').catch(() => [])); put('banners', api('/api/banners'));
    put('seconds', api('/api/under').then((d) => d.videos.filter((y) => y.status === 'done'))); put('tracks', api('/api/music').then((d) => d.tracks.filter((y) => y.status === 'done')));
  }, []);
  return x;
}

export default function Studio({ params }) {
  const like = params.get('like'); // "Ideas like it" on Home: new ideas next to the best video so far
  const [topic, setTopic] = useState(params.get('topic') || like || '');
  const [own, setOwn] = useState(false);
  const [script, setScript] = useState('');
  const [made, setMade] = useState(DEFAULT_MADE);
  const [opts, setOpts] = useState({ ...DEFAULT_OPTIONS, format: 'crop', hook: 'start', language: 'en', fx: { ...DEFAULT_OPTIONS.fx, bar: true } });
  const [style, setStyle] = useState(loadStyle);
  const [ideas, setIdeas] = useState([]);
  const [jobs, setJobs] = useState(null);
  const s = useStudio(), act = useAction(), think = useAction();
  const load = () => api('/api/shorts').then((l) => setJobs(l.filter((j) => j.made)));
  const getIdeas = (t) => think.run(async () => setIdeas((await api('/api/studio/ideas', { body: { niche: t } })).ideas));
  useEffect(() => { act.run(load); if (like) getIdeas(like); }, []);
  const active = jobs?.some((j) => ACTIVE.includes(j.status));
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(() => load().catch(() => {}), 4000);
    return () => clearInterval(t);
  }, [active]);
  const send = (t, words) => {
    const { split, fx, count, length, ...rest } = opts;
    return api('/api/studio', { body: { ...rest, under: JSON.stringify(split.id ? split : null), fx: JSON.stringify(fxBody(fx)), style: JSON.stringify(style), made: { ...made, topic: t, script: words } } });
  };
  const all = () => act.run(async () => { for (const i of ideas) await send(i, ''); setIdeas([]); await load(); });
  const start = (e) => {
    e.preventDefault();
    act.run(async () => {
      await send(topic, own ? script : '');
      setTopic(''); setScript('');
      await load();
    });
  };
  return (
    <>
      <p className="muted">Write a topic and get an original video: AI writes the script from Wikipedia facts, a narrator reads it, every scene gets its own picture, and subtitles, music and effects go on top. Nothing is taken from other creators.</p>
      <form className="cols shorts-setup" onSubmit={start}>
        <div className="form">
          <label>Topic<input value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={300} placeholder="Why it rains diamonds on Neptune" required={!own} /></label>
          <div className="filters">
            <button type="button" className="secondary small" disabled={think.loading || !topic.trim()} onClick={() => getIdeas(topic)}><Lightbulb size={15} aria-hidden="true" /> {think.loading ? 'Thinking…' : 'Ideas about this'}</button>
            <button type="button" className={`chip-btn ${own ? 'on' : ''}`} aria-pressed={own} onClick={() => setOwn(!own)}>Use my own script</button>
          </div>
          <ErrorText error={think.error} />
          {ideas.length > 0 && <div className="filters"><span className="muted">Press one to use it, or</span><button type="button" className="secondary small" disabled={act.loading} onClick={() => confirm(`Make ${ideas.length} videos, one after another? Each takes 15–30 minutes.`) && all()}>Make all {ideas.length}</button></div>}
          {ideas.length > 0 && <div className="idea-list">{ideas.map((i) => <button key={i} type="button" className="chip-btn" onClick={() => { setTopic(i); setIdeas([]); }}>{i}</button>)}</div>}
          {own && <label>Your script<textarea rows="7" maxLength={4000} value={script} onChange={(e) => setScript(e.target.value)} required placeholder="The exact words the narrator says. AI only adds the pictures and title." /></label>}
          <MadeOptions v={made} set={setMade} info={s.info} packs={s.packs} />
          <button disabled={act.loading || (!topic.trim() && !(own && script.trim()))}><Sparkles size={16} aria-hidden="true" /> {act.loading ? 'Starting…' : 'Make the video'}</button>
          <span className="muted">Takes about 15–30 minutes on this PC; you can leave this page, but keep Clipnaut running. Keep VoiceStudio open.</span>
          <ErrorText error={act.error} />
        </div>
        <section>
          <h2>Subtitles and look</h2>
          <Looks value={{ style, opts, made }} use={(p) => { setStyle({ ...style, ...p.style }); setOpts({ ...opts, ...p.opts, format: 'crop' }); if (p.made) setMade({ ...made, ...p.made }); }} />
          <StyleEditor s={style} set={setStyle} />
          <div className="form"><ClipOptions v={opts} set={setOpts} seconds={s.seconds} banners={s.banners} tracks={s.tracks} made /></div>
        </section>
      </form>
      {jobs && !jobs.length && <p className="muted">Your AI videos will appear here.</p>}
      {jobs?.filter((j) => ACTIVE.includes(j.status) && j.script).map((j) => <section key={`s${j.id}`} className="panel"><h2>Script: {j.script.title}</h2><ol>{j.script.scenes.map((x, i) => <li key={i}>{x.say}</li>)}</ol></section>)}
      {jobs?.map((j) => <Job key={j.id} job={j} style={style} opts={opts} refresh={load} />)}
    </>
  );
}
