import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { ErrorText } from '../ui.jsx';
import Looks from '../Looks.jsx';

const DEFAULT_STYLE = {
  font: 'Arial Black', size: 90, color: '#ffffff', highlight: '#ffe600', outline: '#000000', outlineWidth: 6, shadow: 2,
  position: 'middle', wordsPerLine: 3, uppercase: true, animation: 'pop', box: false,
};
const PRESETS = {
  Bounce: { font: 'Poppins ExtraBold', size: 110, color: '#ffffff', highlight: '#fff000', outlineWidth: 7, wordsPerLine: 3, uppercase: true, animation: 'pop', box: false },
  Hype: { font: 'Anton', size: 130, color: '#ffffff', highlight: '#ff3c3c', outlineWidth: 7, wordsPerLine: 2, uppercase: true, animation: 'pop', box: false },
  'One word': { font: 'Arial Black', size: 90, color: '#fff000', highlight: '#fff000', outline: '#000000', outlineWidth: 7, wordsPerLine: 1, uppercase: true, animation: 'pop', box: false, position: 'middle' }, // Arial Black has Cyrillic letters
  Clean: { font: 'Poppins ExtraBold', size: 84, color: '#ffffff', highlight: '#ffd76b', outlineWidth: 5, wordsPerLine: 4, uppercase: false, animation: 'highlight', box: false },
};
const FORMATS = [['blur', 'Full video + blurred background'], ['zoom', 'Zoomed in + blurred background'], ['crop', 'Fill the screen, center'], ['left', 'Fill the screen, left side'], ['right', 'Fill the screen, right side'], ['split', 'Split: left half on top, right half below'], ['gameplay', 'Gameplay + facecam in the corner'], ['fit', 'Full video on black'], ['original', 'Keep original shape']];
const FONTS = ['Poppins ExtraBold', 'Anton', 'Archivo Black', 'Arial Black', 'Impact', 'Segoe UI Black', 'Arial', 'Verdana', 'Trebuchet MS', 'Comic Sans MS', 'Georgia'];
export const LENGTHS = { '15-30': [15, 30], '20-45': [20, 45], '30-60': [30, 60], '45-90': [45, 90] };
export const ACTIVE = ['uploading', 'queued', 'downloading', 'transcribing', 'choosing', 'making', 'rendering'];

export function loadStyle() {
  try { return { ...DEFAULT_STYLE, ...JSON.parse(localStorage.getItem('shortsStyle')) }; } catch { return DEFAULT_STYLE; }
}

// Approximate on-page preview of the burned-in subtitles (the real ones are drawn by ffmpeg/libass).
function Preview({ s }) {
  const words = ['This', 'changed', 'everything'].slice(0, Math.max(1, Math.min(3, s.wordsPerLine)));
  const stroke = s.box ? 'none' : `${s.outlineWidth * 0.35}px ${s.outline}`;
  return (
    <div className={`phone pos-${s.position}`} aria-label="Subtitle preview">
      <p style={{
        fontFamily: `'${s.font}', sans-serif`, fontWeight: 900, fontSize: s.size * 0.19, color: s.color,
        WebkitTextStroke: stroke, paintOrder: 'stroke fill', textShadow: s.shadow ? `${s.shadow}px ${s.shadow}px 0 rgba(0,0,0,.6)` : 'none',
        textTransform: s.uppercase ? 'uppercase' : 'none', background: s.box ? 'rgba(0,0,0,.6)' : 'none',
      }}>
        {words.map((w, i) => (
          <span key={w} style={i === 1 && s.animation !== 'none' ? { color: s.highlight, fontSize: s.animation === 'pop' ? '1.12em' : undefined } : undefined}>{w} </span>
        ))}
      </p>
    </div>
  );
}

export function StyleEditor({ s, set }) {
  const f = (k) => (e) => set({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'range' || e.target.type === 'number' ? +e.target.value : e.target.value });
  return (
    <div className="style-editor">
      <Preview s={s} />
      <div className="form compact">
        <div className="filters">{Object.entries(PRESETS).map(([n, p]) => <button key={n} type="button" className="chip-btn" onClick={() => set({ ...s, ...p })}>{n}</button>)}</div>
        <label>Font
          <input list="fonts" value={s.font} onChange={f('font')} />
          <datalist id="fonts">{FONTS.map((x) => <option key={x} value={x} />)}</datalist>
        </label>
        <label>Size: {s.size}<input type="range" min="40" max="160" value={s.size} onChange={f('size')} /></label>
        <div className="row">
          <label>Text<input type="color" value={s.color} onChange={f('color')} /></label>
          <label>Spoken word<input type="color" value={s.highlight} onChange={f('highlight')} /></label>
          <label>Outline<input type="color" value={s.outline} onChange={f('outline')} /></label>
        </div>
        <label>Outline thickness: {s.outlineWidth}<input type="range" min="0" max="14" value={s.outlineWidth} onChange={f('outlineWidth')} /></label>
        <div className="row">
          <label>Position
            <select value={s.position} onChange={f('position')}>
              <option value="top">Top</option><option value="middle">Middle</option><option value="bottom">Bottom</option>
            </select>
          </label>
          <label>Words at once
            <select value={s.wordsPerLine} onChange={f('wordsPerLine')}>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n}>{n}</option>)}</select>
          </label>
          <label>Effect
            <select value={s.animation} onChange={f('animation')}>
              <option value="pop">Highlight + pop</option><option value="highlight">Highlight</option><option value="none">Plain</option>
            </select>
          </label>
        </div>
        <label className="check"><input type="checkbox" checked={s.uppercase} onChange={f('uppercase')} /> ALL CAPS</label>
        <label className="check"><input type="checkbox" checked={s.box} onChange={f('box')} /> Dark box behind text</label>
        <button type="button" className="secondary small" onClick={() => set(DEFAULT_STYLE)}>Reset style</button>
      </div>
    </div>
  );
}

export const DEFAULT_OPTIONS = { count: 6, length: '20-45', format: 'blur', language: '', hook: 'all', banner: '', split: { id: '', share: 50, place: 'bottom', volume: 0 }, fx: { pauses: false, zoom: false, speed: 1, bar: false, barColor: '#ffe600', music: '', musicVolume: 25 } };
export const fxBody = (x) => ({ ...DEFAULT_OPTIONS.fx, ...x, speed: +x.speed, musicVolume: +x.musicVolume });

function Effects({ v, set, tracks, made }) {
  const f = (k) => (e) => set({ ...v, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <fieldset><legend>Effects</legend>
      <label className="check"><input type="checkbox" checked={v.pauses} onChange={f('pauses')} /> Cut out pauses</label>
      {!made && <label className="check"><input type="checkbox" checked={v.zoom} onChange={f('zoom')} /> Punch-in zooms at new sentences</label>}
      <label className="check"><input type="checkbox" checked={v.bar} onChange={f('bar')} /> Progress bar on top {v.bar && <input type="color" aria-label="Bar color" value={v.barColor} onChange={f('barColor')} />}</label>
      <label>Speed: {(+v.speed).toFixed(2)}×<input type="range" min="1" max="1.5" step="0.05" value={v.speed} onChange={f('speed')} /></label>
      <label>Music under the voice
        <select value={v.music} onChange={f('music')}><option value="">No music</option>{tracks.length > 0 && <option value="random">Random for each clip</option>}{tracks.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <span className="muted"><a href="#/music">Make or upload music →</a></span>
      </label>
      {v.music && <label>Music volume: {v.musicVolume}%<input type="range" min="5" max="80" step="5" value={v.musicVolume} onChange={f('musicVolume')} /></label>}
    </fieldset>
  );
}

// Everything about how clips are made, except the subtitle style.
// made: options for AI videos, which are always one whole video.
// languageLabel: in automations it also decides which videos are taken.
export function ClipOptions({ v, set, seconds, banners, tracks = [], made, languageLabel, countLabel = 'How many clips', counts = [3, 4, 5, 6, 7, 8, 9, 10] }) {
  const f = (k) => (e) => set({ ...v, [k]: e.target.value }), split = v.split;
  const setSplit = (x) => set({ ...v, split: { ...split, ...x } });
  return (
    <>
      {!made && <div className="row">
        <label>{countLabel}
          <select value={v.count} onChange={(e) => set({ ...v, count: +e.target.value })}>{counts.map((n) => <option key={n}>{n}</option>)}</select>
        </label>
        <label>Clip length
          <select value={v.length} onChange={f('length')}>{Object.keys(LENGTHS).map((k) => <option key={k} value={k}>{k} s</option>)}</select>
        </label>
      </div>}
      <div className="row">
        {!made && <label>Frame
          <select value={v.format} onChange={f('format')}>
            {FORMATS.map(([x, l]) => <option key={x} value={x}>{l}</option>)}
          </select>
        </label>}
        <label>{languageLabel || 'Language'}
          <select value={v.language} onChange={f('language')}>
            <option value="">{languageLabel ? 'Any language' : 'Detect'}</option><option value="en">English</option><option value="es">Spanish</option><option value="ru">Russian</option><option value="hy">Armenian</option>
            <option value="de">German</option><option value="fr">French</option><option value="pt">Portuguese</option><option value="it">Italian</option><option value="hi">Hindi</option><option value="ar">Arabic</option><option value="tr">Turkish</option><option value="uk">Ukrainian</option>
          </select>
        </label>
      </div>
      <label>Hook headline
        <select value={v.hook} onChange={f('hook')}><option value="all">Whole clip</option><option value="start">First 3 seconds</option><option value="off">Off</option></select>
      </label>
      <fieldset><legend>Split screen</legend>
        <label>Second video (satisfying, gameplay…)
          <select value={split.id} onChange={(e) => setSplit({ id: e.target.value })}>
            <option value="">Off</option>{seconds.length > 0 && <option value="random">Random for each clip</option>}{seconds.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <span className="muted"><a href="#/split">Make or upload second videos →</a></span>
        </label>
        {split.id && (
          <div className="split-options">
            <div className={`split-demo ${split.place}`} aria-hidden="true"><span style={{ height: `${split.share}%` }}>Your video</span><span style={{ height: `${100 - split.share}%` }}>Second</span></div>
            <div className="form compact">
              <label>Your video takes: {split.share}%<input type="range" min="30" max="70" step="5" value={split.share} onChange={(e) => setSplit({ share: +e.target.value })} /></label>
              <label>Second video is<select value={split.place} onChange={(e) => setSplit({ place: e.target.value })}><option value="bottom">At the bottom</option><option value="top">At the top</option></select></label>
              <label>Its sound: {split.volume}%<input type="range" min="0" max="100" step="5" value={split.volume} onChange={(e) => setSplit({ volume: +e.target.value })} /></label>
            </div>
          </div>
        )}
      </fieldset>
      <label>Banner
        <select value={v.banner} onChange={f('banner')}>
          <option value="">No banner</option>{banners.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <span className="muted"><a href="#/banners">Make or edit banners →</a></span>
      </label>
      <Effects v={{ ...DEFAULT_OPTIONS.fx, ...v.fx }} set={(x) => set({ ...v, fx: x })} tracks={tracks} made={made} />
    </>
  );
}

// Change one clip: its start and end, headline, title and subtitles.
function ClipEditor({ job, i, c, close, refresh }) {
  const [v, setV] = useState({ start: c.start, end: c.end, title: c.title, hook: c.hook || '', text: null });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api(`/api/shorts/text?id=${job.id}&clip=${i}`).then((d) => setV((o) => ({ ...o, text: d.text })), (e) => setError(e.message)); }, []);
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const step = (k, n) => setV({ ...v, [k]: +Math.min(job.duration, Math.max(0, +v[k] + n)).toFixed(2) });
  const Time = ({ k, label }) => <div className="time-step"><span>{label}</span><button type="button" className="secondary small" onClick={() => step(k, -0.5)} aria-label={`${label} half a second earlier`}>−</button><strong>{(+v[k]).toFixed(1)} s</strong><button type="button" className="secondary small" onClick={() => step(k, 0.5)} aria-label={`${label} half a second later`}>+</button></div>;
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await api('/api/shorts/clip', { body: { id: job.id, clip: i, ...v, start: +v.start, end: +v.end } }); await refresh(); close(); } catch (x) { setError(x.message); setBusy(false); }
  };
  return (
    <form className="form compact clip-editor" onSubmit={save}>
      {Time({ k: 'start', label: 'Start' })}{Time({ k: 'end', label: 'End' })}
      <span className="muted">{(v.end - v.start).toFixed(1)} s long</span>
      <label>Headline<input value={v.hook} maxLength={60} onChange={set('hook')} /></label>
      <label>Title<input value={v.title} maxLength={100} onChange={set('title')} /></label>
      <label>Subtitles<textarea rows="5" value={v.text ?? ''} disabled={v.text === null} onChange={set('text')} /><span className="muted">Fix wrong words here. After changing start or end, save once, then fix words.</span></label>
      <ErrorText error={error} />
      <div className="row"><button className="small" disabled={busy || v.text === null}>{busy ? 'Saving…' : 'Save and render'}</button><button type="button" className="secondary small" onClick={close}>Cancel</button></div>
    </form>
  );
}

export function Job({ job, style, opts, refresh }) {
  const { banner, format, hook, fx } = opts, under = opts.split.id ? opts.split : null;
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const act = (fn) => fn().then(refresh, (e) => setError(e.message));
  const busy = ACTIVE.includes(job.status);
  const ts = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  return (
    <section className="panel">
      <div className="job-head">
        <h2>{job.name} {job.automation && <span className="pill">Automation: {job.automation}</span>} {job.banner && <span className="pill">Banner: {job.banner.name}</span>}</h2>
        <div className="row">
          {job.clips.length > 0 && !busy && (
            <button className="secondary small" onClick={() => act(() => api('/api/shorts/rerender', { body: { id: job.id, style, banner, format, hook, under, fx: fxBody(fx) } }))}>Re-do with current settings</button>
          )}
          {!busy && <button className="secondary small" onClick={() => confirm('Delete this video and its clips?') && act(() => api(`/api/shorts?id=${job.id}`, { method: 'DELETE' }))}>Delete</button>}
        </div>
      </div>
      {busy && <p className="muted" role="status"><span className="spinner" aria-hidden="true" /> {job.step} {job.progress}</p>}
      {job.note && <p className="muted">{job.note}</p>}
      {job.credit && <p className="muted">{job.credit}</p>}
      {job.format === 'gameplay' && job.facecam === null && <p className="muted">No facecam was found, so the video fills the screen.</p>}
      {job.status === 'error' && <p className="error">{job.error}</p>}
      <ErrorText error={error} />
      {job.clips.length > 0 && (
        <div className="shorts stagger">
          {job.clips.map((c, i) => (
            <figure key={i}>
              {c.version ? <video controls preload="metadata" src={`/api/shorts/file?id=${job.id}&clip=${i}&v=${c.version}`} /> : <div className="video-wait">Rendering…</div>}
              <figcaption>
                <div className="row"><span className={`pill ${c.score >= 70 ? 'good' : c.score >= 45 ? 'ok' : 'bad'}`}>{c.score}</span><strong>{c.title}</strong></div>
                {c.hook && <p><span className="chip">{c.hook}</span> {c.category && c.category !== 'other' && <span className="muted">{c.category}</span>}</p>}
                <p className="muted">{ts(c.start)}–{ts(c.end)} · {Math.round(c.end - c.start)}s · {c.reason}</p>
                {c.hashtags?.length > 0 && <p className="muted">{c.hashtags.map((h) => `#${h}`).join(' ')}</p>}
                {c.version && !busy && (
                  <p className="actions">
                    <a href={`/api/shorts/file?id=${job.id}&clip=${i}`} download={`${c.title.replace(/[^\w -]/g, '').slice(0, 60) || 'short'}.mp4`}>Download</a>
                    <button type="button" className="link" onClick={() => setEditing(editing === i ? null : i)}>Edit</button>
                    <a href={`#/autopost?clip=${job.id}:${i}`}>Write &amp; post with AI →</a>
                    <a href={`#/upload?clip=${job.id}:${i}&title=${encodeURIComponent(c.title.slice(0, 90) + ' #Shorts')}&description=${encodeURIComponent([c.description, (c.hashtags || []).map((h) => `#${h}`).join(' ')].filter(Boolean).join('\n\n'))}&tags=${encodeURIComponent((c.hashtags || []).join(', '))}`}>Post →</a>
                  </p>
                )}
                {editing === i && !busy && <ClipEditor job={job} i={i} c={c} close={() => setEditing(null)} refresh={refresh} />}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </section>
  );
}

export default function Shorts() {
  const [style, setStyle] = useState(loadStyle);
  const [file, setFile] = useState(null);
  const [link, setLink] = useState('');
  const [opts, setOpts] = useState(DEFAULT_OPTIONS);
  const [seconds, setSeconds] = useState([]);
  const { count, length, format, language, hook, banner } = opts, under = opts.split.id ? opts.split : null;
  const [tracks, setTracks] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [banners, setBanners] = useState([]);
  const [upload, setUpload] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { try { localStorage.setItem('shortsStyle', JSON.stringify(style)); } catch { /* private mode */ } }, [style]);
  const refresh = () => api('/api/shorts').then(setJobs, (e) => setError(e.message));
  useEffect(() => { refresh(); api('/api/banners').then(setBanners, (e) => setError(e.message)); api('/api/under').then((d) => setSeconds(d.videos.filter((x) => x.status === 'done')), (e) => setError(e.message)); api('/api/music').then((d) => setTracks(d.tracks.filter((x) => x.status === 'done')), () => {}); }, []);
  const active = jobs.some((j) => ACTIVE.includes(j.status));
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(refresh, 4000);
    return () => clearInterval(t);
  }, [active]);

  function start(e) {
    e.preventDefault();
    setError('');
    const [minLen, maxLen] = LENGTHS[length];
    const options = { count, minLen, maxLen, format, hook, language, banner, under: JSON.stringify(under), fx: JSON.stringify(fxBody(opts.fx)), style: JSON.stringify(style) };
    if (!file) {
      setUpload(0);
      api('/api/shorts/link', { body: { ...options, url: link, name: link } }).then(() => { setLink(''); refresh(); }, (er) => setError(er.message)).finally(() => setUpload(null));
      return;
    }
    setUpload(0);
    const qs = new URLSearchParams({ ...options, name: file.name.replace(/\.[^.]+$/, '') });
    // XHR instead of fetch: it reports upload progress.
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/shorts?${qs}`);
    xhr.setRequestHeader('Content-Type', file.type || 'video/mp4');
    xhr.upload.onprogress = (ev) => ev.lengthComputable && setUpload(Math.round((ev.loaded / ev.total) * 100));
    xhr.onload = () => {
      setUpload(null);
      if (xhr.status >= 300) setError(JSON.parse(xhr.responseText || '{}').error || `Upload failed (${xhr.status})`);
      else { setFile(null); e.target.reset(); refresh(); }
    };
    xhr.onerror = () => { setUpload(null); setError('Network error during upload'); };
    xhr.send(file);
  }

  return (
    <>
      <p className="muted">Upload a long video. Clipnaut listens to it, finds the strongest moments from what is said and how loud and fast you speak, then cuts them into vertical Shorts with subtitles in your style.
        Speech-to-text runs in the VoiceStudio app on this PC, so keep it open.</p>
      <div className="cols shorts-setup">
        <form className="form" onSubmit={start}>
          <label>Video<input type="file" accept="video/*" onChange={(e) => setFile(e.target.files[0] || null)} /></label>
          <label>or a link<input type="url" value={link} disabled={!!file} placeholder="YouTube, Twitch or Kick link" onChange={(e) => setLink(e.target.value)} /><span className="muted">Only use videos you own or may reuse.</span></label>
          <ClipOptions v={opts} set={setOpts} seconds={seconds} banners={banners} tracks={tracks} />
          <button disabled={(!file && !link.trim()) || upload !== null}>{upload !== null ? (file ? `Uploading ${upload}%` : 'Starting…') : 'Find the best moments'}</button>
          {upload !== null && <progress value={upload} max="100" aria-label="Upload progress" />}
          <ErrorText error={error} />
        </form>
        <section>
          <h2>Your subtitle style</h2>
          <Looks value={{ style, opts }} use={(p) => { setStyle({ ...DEFAULT_STYLE, ...p.style }); setOpts({ ...DEFAULT_OPTIONS, ...p.opts, format: p.opts.format || 'blur' }); }} />
          <StyleEditor s={style} set={setStyle} />
        </section>
      </div>
      {jobs.filter((j) => !j.made).map((j) => <Job key={j.id} job={j} style={style} opts={opts} refresh={refresh} />)}
    </>
  );
}
