import { useEffect, useRef, useState } from 'react';
import { Plus, Type } from 'lucide-react';
import { api, request } from '../api.js';
import { ErrorText, useAction } from '../ui.jsx';

const mediaUrl = (b) => `/api/banners/media?id=${b.id}&v=${b.version}`;
const TEXT = { value: 'SUBSCRIBE', color: '#ffffff', bg: '#2b6ff5', font: 'Arial Black', radius: 40 };

async function send(path, blob) {
  const res = await request(path, { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Upload failed (${res.status})`);
  return data;
}

// Text banners are drawn here and stored as a PNG, so they render like any other image.
function drawText(t) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  const lines = (t.value || ' ').split('\n').slice(0, 4), font = `120px "${t.font}", sans-serif`;
  g.font = font;
  c.width = Math.min(3000, Math.max(200, Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width))) + 140));
  c.height = lines.length * 140 + 80;
  g.fillStyle = t.bg;
  g.beginPath(); g.roundRect(0, 0, c.width, c.height, (t.radius / 100) * (c.height / 2)); g.fill();
  Object.assign(g, { font, fillStyle: t.color, textAlign: 'center', textBaseline: 'middle' });
  lines.forEach((l, i) => g.fillText(l, c.width / 2, 40 + 70 + i * 140, c.width - 100));
  return new Promise((resolve) => c.toBlob(resolve, 'image/png'));
}

// Same formula as ffmpeg's chromakey: distance in the UV plane.
function chromaKey(img, s) {
  const [r0, g0, b0] = [1, 3, 5].map((i) => parseInt(s.chromaColor.slice(i, i + 2), 16));
  const U = (r, g, b) => -0.169 * r - 0.331 * g + 0.5 * b, V = (r, g, b) => 0.5 * r - 0.419 * g - 0.081 * b;
  const u0 = U(r0, g0, b0), v0 = V(r0, g0, b0), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const diff = Math.hypot(U(d[i], d[i + 1], d[i + 2]) - u0, V(d[i], d[i + 1], d[i + 2]) - v0) / (255 * Math.SQRT2);
    const a = s.blend > 0.0001 ? Math.min(1, Math.max(0, (diff - s.similarity) / s.blend)) : diff > s.similarity ? 1 : 0;
    d[i + 3] *= a;
  }
  return img;
}

function Stage({ b, set, wide, bg, picking, onPick }) {
  const stage = useRef(null), canvas = useRef(null), media = useRef(null);
  const [src, setSrc] = useState(null); // { el, w, h }
  const url = mediaUrl(b);
  useEffect(() => {
    let live = true, el;
    if (b.kind === 'image' || b.type === 'image/gif') { el = new Image(); el.onload = () => live && setSrc({ el, w: el.naturalWidth, h: el.naturalHeight }); } else {
      el = document.createElement('video');
      Object.assign(el, { muted: true, loop: true, playsInline: true });
      el.onloadeddata = () => { if (live) { setSrc({ el, w: el.videoWidth, h: el.videoHeight }); el.play().catch(() => {}); } };
    }
    el.src = url; media.current = el;
    return () => { live = false; el.pause?.(); el.removeAttribute('src'); };
  }, [url]);
  useEffect(() => {
    if (!src || !canvas.current) return undefined;
    const c = canvas.current, k = Math.min(1, 420 / Math.max(src.w, src.h));
    c.width = Math.max(1, Math.round(src.w * k)); c.height = Math.max(1, Math.round(src.h * k));
    const g = c.getContext('2d', { willReadFrequently: true });
    const paint = () => {
      g.clearRect(0, 0, c.width, c.height);
      g.drawImage(src.el, 0, 0, c.width, c.height);
      if (b.chroma && !picking) g.putImageData(chromaKey(g.getImageData(0, 0, c.width, c.height), b), 0, 0);
    };
    paint();
    if (src.el.tagName !== 'VIDEO') return undefined;
    const t = setInterval(paint, 80);
    return () => clearInterval(t);
  }, [src, b.chroma, b.chromaColor, b.similarity, b.blend, picking]);

  const [ar, sr] = [src ? src.w / src.h : 1, wide ? 16 / 9 : 9 / 16];
  const W = Math.min(b.size / 100, ar / sr), H = (W * sr) / ar; // like ffmpeg: never taller than the frame
  const down = (e) => {
    if (picking) {
      const r = canvas.current.getBoundingClientRect();
      const p = canvas.current.getContext('2d').getImageData(((e.clientX - r.left) / r.width) * canvas.current.width, ((e.clientY - r.top) / r.height) * canvas.current.height, 1, 1).data;
      return onPick(`#${[p[0], p[1], p[2]].map((n) => n.toString(16).padStart(2, '0')).join('')}`);
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const s = stage.current.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY, bx = b.x, by = b.y;
    const clamp = (n) => Math.round(Math.min(100, Math.max(0, n)));
    const move = (ev) => set({
      x: W < 1 ? clamp(bx + ((ev.clientX - x0) / (s.width * (1 - W))) * 100) : bx,
      y: H < 1 ? clamp(by + ((ev.clientY - y0) / (s.height * (1 - H))) * 100) : by,
    });
    const el = e.currentTarget;
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', () => el.removeEventListener('pointermove', move), { once: true });
    return undefined;
  };
  return (
    <div ref={stage} className={`stage ${wide ? 'wide' : ''}`} style={bg ? { backgroundImage: `url(${bg})` } : undefined}>
      <div className="shade" style={{ opacity: b.dim / 100 }} />
      <canvas ref={canvas} role="img" aria-label="Banner preview, drag to move" onPointerDown={down}
        style={{ width: `${W * 100}%`, height: `${H * 100}%`, left: `${(1 - W) * b.x}%`, top: `${(1 - H) * b.y}%`, opacity: b.opacity / 100, cursor: picking ? 'crosshair' : undefined }} />
    </div>
  );
}

function Editor({ banner, onSaved, onDeleted }) {
  const [b, setB] = useState(banner);
  const [wide, setWide] = useState(false);
  const [bg, setBg] = useState('');
  const [picking, setPicking] = useState(false);
  const [saved, setSaved] = useState(false);
  const act = useAction();
  const set = (patch) => { setSaved(false); setB((old) => ({ ...old, ...patch })); };
  useEffect(() => () => { if (bg) URL.revokeObjectURL(bg); }, [bg]);
  const slider = (k, label, min, max, step = 1, unit = '') => <label>{label}: {b[k]}{unit}<input type="range" min={min} max={max} step={step} value={b[k]} onChange={(e) => set({ [k]: +e.target.value })} /></label>;
  const save = () => act.run(async () => {
    let next = await api('/api/banners/update', { body: b });
    if (b.text && JSON.stringify(b.text) !== JSON.stringify(banner.text)) next = await send(`/api/banners/media?id=${b.id}`, await drawText(b.text));
    setB(next); onSaved(next); setSaved(true);
  });
  const text = (k) => (e) => set({ text: { ...b.text, [k]: e.target.type === 'range' ? +e.target.value : e.target.value } });
  const sample = 20, startS = sample * b.at / 100, total = b.mode === 'overlay' ? sample : b.mode === 'pause' ? sample + b.seconds : startS + b.seconds;
  const explain = {
    overlay: 'The video keeps playing under the banner.',
    pause: 'The video and its sound stop while the banner shows, then continue from the same moment.',
    end: 'The video stops, the banner shows, and the clip ends there. The rest of the clip is not used.',
  }[b.mode];
  return (
    <section className="panel">
      <div className="banner-edit">
        <div>
          <Stage b={b} set={set} wide={wide} bg={bg} picking={picking} onPick={(c) => { set({ chromaColor: c }); setPicking(false); }} />
          <p className="muted">{picking ? 'Click the background color in the banner.' : 'Drag the banner to move it.'}</p>
          <div className="filters">
            <button type="button" className="secondary small" onClick={() => setWide(!wide)}>{wide ? 'Show vertical' : 'Show wide'}</button>
            <label className="button secondary small">Test background<input className="sr-only" type="file" accept="image/*" onChange={(e) => e.target.files[0] && setBg(URL.createObjectURL(e.target.files[0]))} /></label>
          </div>
        </div>
        <div>
          <div className="banner-fields">
            <fieldset><legend>Banner</legend>
              <label>Name<input value={b.name} maxLength={60} onChange={(e) => set({ name: e.target.value })} /></label>
              {b.text ? (
                <>
                  <label>Text<textarea rows="2" maxLength={200} value={b.text.value} onChange={text('value')} /></label>
                  <div className="row"><label>Text color<input type="color" value={b.text.color} onChange={text('color')} /></label><label>Background<input type="color" value={b.text.bg} onChange={text('bg')} /></label></div>
                  <label>Font<input value={b.text.font} onChange={text('font')} /></label>
                  <label>Round corners: {b.text.radius}%<input type="range" min="0" max="100" value={b.text.radius} onChange={text('radius')} /></label>
                  <span className="muted">Text changes appear in the preview after saving.</span>
                </>
              ) : <label>Replace file<input type="file" accept="image/png,image/jpeg,image/gif,video/mp4,video/webm,video/quicktime" onChange={(e) => { const f = e.target.files[0]; if (f) act.run(async () => { const n = await send(`/api/banners/media?id=${b.id}`, f); set({ type: n.type, kind: n.kind, version: n.version, media: n.media }); onSaved(n); }); }} /></label>}
            </fieldset>
            <fieldset><legend>Green screen (chroma key)</legend>
              <label className="check"><input type="checkbox" checked={b.chroma} onChange={(e) => set({ chroma: e.target.checked })} /> Remove a background color</label>
              {b.chroma && (
                <>
                  <div className="row"><label>Color<input type="color" value={b.chromaColor} onChange={(e) => set({ chromaColor: e.target.value })} /></label><button type="button" className="secondary small" onClick={() => setPicking(!picking)}>{picking ? 'Cancel' : 'Pick from banner'}</button></div>
                  {slider('similarity', 'Strength', 0.01, 0.6, 0.01)}
                  {slider('blend', 'Soft edges', 0, 0.5, 0.01)}
                </>
              )}
            </fieldset>
            <fieldset><legend>Size and place</legend>
              {slider('size', 'Width', 5, 100, 1, '% of screen')}
              {slider('x', 'Left to right', 0, 100, 1, '%')}
              {slider('y', 'Top to bottom', 0, 100, 1, '%')}
              {slider('opacity', 'Opacity', 5, 100, 1, '%')}
              {slider('dim', 'Darken video behind', 0, 90, 5, '%')}
            </fieldset>
            <fieldset><legend>Timing</legend>
              <label>When the banner appears
                <select value={b.mode} onChange={(e) => set({ mode: e.target.value })}>
                  <option value="overlay">Video keeps playing</option><option value="pause">Video stops, then continues</option><option value="end">Video stops and the clip ends</option>
                </select>
              </label>
              {slider('at', 'Appears at', 0, 100, 1, '% of the clip')}
              {slider('seconds', 'Shows for', 0.5, 30, 0.5, ' s')}
              <div className="timeline" aria-hidden="true"><i style={{ left: `${(Math.min(startS, total - Math.min(b.seconds, total)) / total) * 100}%`, width: `${(Math.min(b.seconds, total) / total) * 100}%` }} /></div>
              <span className="muted">{explain} A 20 s clip becomes {+total.toFixed(1)} s.</span>
            </fieldset>
            <fieldset><legend>Animation and sound</legend>
              <label>Slides in from
                <select value={b.motion} onChange={(e) => set({ motion: e.target.value })}>{[['none', 'No slide'], ['left', 'Left'], ['right', 'Right'], ['top', 'Top'], ['bottom', 'Bottom']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              </label>
              {slider('fade', 'Fade in and out', 0, 2, 0.1, ' s')}
              {b.media?.audio && slider('volume', 'Banner sound', 0, 200, 5, '%')}
            </fieldset>
          </div>
          <p className="actions">
            <button disabled={act.loading} onClick={save}>{act.loading ? 'Saving…' : 'Save banner'}</button>
            <button className="secondary" onClick={() => confirm(`Delete the banner "${b.name}"?`) && act.run(async () => { await api(`/api/banners?id=${b.id}`, { method: 'DELETE' }); onDeleted(b.id); })}>Delete</button>
            {saved && <span className="up" role="status">Saved.</span>}
          </p>
          <ErrorText error={act.error} />
        </div>
      </div>
    </section>
  );
}

export default function Banners() {
  const [list, setList] = useState(null);
  const [id, setId] = useState(null);
  const act = useAction();
  useEffect(() => { act.run(async () => { const l = await api('/api/banners'); setList(l); setId(l[0]?.id); }); }, []);
  const add = (blob, settings) => act.run(async () => {
    const b = await send(`/api/banners?settings=${encodeURIComponent(JSON.stringify(settings))}`, blob);
    setList((l) => [b, ...(l || [])]); setId(b.id);
  });
  const current = list?.find((b) => b.id === id);
  return (
    <>
      <p className="muted">Your banner collection. Upload an image, GIF or video (a green-screen one works too) or make a text banner, adjust it, then choose it in the <a href="#/shorts">Shorts maker</a>.</p>
      <div className="filters">
        <label className="button"><Plus size={16} aria-hidden="true" /> Upload banner<input className="sr-only" type="file" accept="image/png,image/jpeg,image/gif,video/mp4,video/webm,video/quicktime"
          onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) add(f, { name: f.name.replace(/\.[^.]+$/, '') }); }} /></label>
        <button className="secondary" disabled={act.loading} onClick={async () => add(await drawText(TEXT), { name: 'Text banner', text: TEXT, size: 60, y: 80 })}><Type size={16} aria-hidden="true" /> Text banner</button>
        {act.loading && <span className="muted">Working…</span>}
      </div>
      <ErrorText error={act.error} />
      {list && !list.length && <p className="muted">No banners yet.</p>}
      <div className="banner-list">
        {list?.map((b) => (
          <button key={b.id} className={`banner-item ${b.id === id ? 'on' : ''}`} aria-pressed={b.id === id} onClick={() => setId(b.id)}>
            {b.kind === 'image' || b.type === 'image/gif' ? <img src={mediaUrl(b)} alt="" /> : <video src={mediaUrl(b)} muted preload="metadata" />}{b.name}
          </button>
        ))}
      </div>
      {current && <Editor key={current.id} banner={current} onSaved={(n) => setList((l) => l.map((x) => (x.id === n.id ? n : x)))} onDeleted={(x) => { const l = list.filter((y) => y.id !== x); setList(l); setId(l[0]?.id); }} />}
    </>
  );
}
