// Banner library (<data folder>/banners/<id>/: media + banner.json) and putting a banner on a finished clip.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { run } from './ffmpeg.js';
import { checkId } from './voices.js';
import { DATA } from './paths.js';

const ROOT = path.join(DATA, 'banners');
fs.mkdirSync(ROOT, { recursive: true });
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const TYPES = ['image/png', 'image/jpeg', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime'];
const dir = (id) => path.join(ROOT, checkId(id));
const write = (b) => fs.writeFileSync(path.join(dir(b.id), 'banner.json'), JSON.stringify(b, null, 2));

export function get(id) {
  try { return JSON.parse(fs.readFileSync(path.join(dir(id), 'banner.json'), 'utf8')); } catch (e) {
    if (e.code === 'ENOENT') throw fail('That banner no longer exists.', 404);
    throw e;
  }
}
export const mediaPath = (id) => path.join(dir(id), 'media');
export const list = () => fs.readdirSync(ROOT).flatMap((id) => { try { return [get(id)]; } catch { return []; } }).sort((a, b) => b.createdAt - a.createdAt);

const num = (v, min, max, d) => (v !== '' && v != null && Number.isFinite(+v) ? Math.min(max, Math.max(min, +v)) : d);
const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : d);
const one = (v, all) => (all.includes(v) ? v : all[0]);
export function cleanBanner(s = {}) {
  return {
    name: String(s.name || 'Banner').trim().slice(0, 60) || 'Banner',
    chroma: !!s.chroma, chromaColor: hex(s.chromaColor, '#00ff00'), similarity: num(s.similarity, 0.01, 0.6, 0.15), blend: num(s.blend, 0, 0.5, 0.05),
    size: num(s.size, 5, 100, 80), x: num(s.x, 0, 100, 50), y: num(s.y, 0, 100, 50), opacity: num(s.opacity, 5, 100, 100),
    at: num(s.at, 0, 100, 50), seconds: num(s.seconds, 0.5, 30, 3), fade: num(s.fade, 0, 2, 0.3),
    mode: one(s.mode, ['overlay', 'pause', 'end']), // video keeps playing / pauses then continues / pauses and the clip ends
    motion: one(s.motion, ['none', 'left', 'right', 'top', 'bottom']), // where it slides in from
    dim: num(s.dim, 0, 90, 0), volume: num(s.volume, 0, 200, 100),
    text: s.text && typeof s.text === 'object' ? {
      value: String(s.text.value || '').slice(0, 200), color: hex(s.text.color, '#ffffff'), bg: hex(s.text.bg, '#2b6ff5'),
      font: /^[\w .-]{1,50}$/.test(s.text.font || '') ? s.text.font : 'Arial Black', radius: num(s.text.radius, 0, 100, 40),
    } : null,
  };
}

export async function probe(file) {
  const j = JSON.parse(await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,avg_frame_rate:format=duration', '-of', 'json', file]));
  const v = j.streams?.find((s) => s.codec_type === 'video');
  if (!v) throw fail('That file has no picture.');
  const [n, d] = (v.avg_frame_rate || '30/1').split('/').map(Number);
  return { duration: +j.format?.duration || 0, fps: Math.min(60, Math.max(10, Math.round(n / d) || 30)), codec: v.codec_name, width: v.width, height: v.height, audio: j.streams.some((s) => s.codec_type === 'audio') };
}

async function store(id, data, type) {
  if (!TYPES.includes(type)) throw fail('Use a PNG, JPG, GIF, MP4, WebM or MOV file.');
  const tmp = `${mediaPath(id)}.new`;
  fs.writeFileSync(tmp, data);
  try {
    const m = await probe(tmp);
    fs.renameSync(tmp, mediaPath(id));
    return { type, kind: type === 'image/png' || type === 'image/jpeg' ? 'image' : 'video', media: m };
  } catch (e) { fs.rmSync(tmp, { force: true }); throw fail(e.status === 400 ? e.message : 'That file could not be read as an image or video.'); }
}

export async function create(data, type, settings) {
  const id = crypto.randomUUID();
  fs.mkdirSync(dir(id));
  try {
    const m = await store(id, data, type);
    const b = { id, createdAt: Date.now(), version: Date.now(), ...cleanBanner({ ...(m.kind === 'video' && { seconds: m.media.duration || 3 }), ...settings }), ...m };
    write(b);
    return b;
  } catch (e) { fs.rmSync(dir(id), { recursive: true, force: true }); throw e; }
}

export async function replaceMedia(id, data, type) {
  const b = { ...get(id), ...await store(id, data, type), version: Date.now() };
  write(b);
  return b;
}

export function update({ id, ...settings }) {
  const old = get(id), b = { ...old, ...cleanBanner({ ...old, ...settings }) };
  write(b);
  return b;
}

export function remove(id) { get(id); fs.rmSync(dir(id), { recursive: true, force: true }); }

// ffmpeg filter graph for input 0 = clip, 1 = banner, 2 = silence (used when the clip has no sound).
export function bannerGraph(b, clip, media) {
  const T = clip.duration, f = (n) => +n.toFixed(3);
  // Keep at least a frame before a pause, and the whole banner inside the clip when nothing pauses.
  const D = b.mode === 'overlay' ? Math.min(b.seconds, T) : b.seconds;
  const S = b.mode === 'overlay' ? f(Math.min(T - D, T * b.at / 100)) : f(Math.min(T, Math.max(0.1, T * b.at / 100)));
  const g = [];
  const src = clip.audio ? '0:a' : '2:a';
  const rest = b.mode === 'pause' && T - S > 0.1;
  if (b.mode === 'overlay') {
    g.push(`[0:v]fps=${clip.fps}[base]`, `[${src}]atrim=0:${f(T)}[snd]`);
  } else {
    g.push(`[0:v]fps=${clip.fps}${rest ? ',split[p][q];[p]' : ','}trim=0:${S},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=${f(D)}[pre]`);
    g.push(`[${src}]${rest ? 'asplit[r][t];[r]' : ''}atrim=0:${S},asetpts=PTS-STARTPTS,apad=whole_dur=${f(S + D)}[apre]`);
    if (rest) g.push(`[q]trim=start=${S},setpts=PTS-STARTPTS[post]`, `[t]atrim=${S}:${f(T)},asetpts=PTS-STARTPTS[apost]`, '[pre][apre][post][apost]concat=n=2:v=1:a=1[base][snd]');
    else g.push('[pre]null[base]', '[apre]anull[snd]');
  }
  const on = `enable='between(t,${S},${f(S + D)})'`;
  if (b.dim) g.push(`[base]drawbox=c=black@${b.dim / 100}:t=fill:${on}[dimmed]`);
  const key = b.chroma ? `chromakey=0x${b.chromaColor.slice(1)}:${b.similarity}:${b.blend},` : '';
  const fade = Math.min(b.fade, D / 2);
  const fades = fade ? `,fade=in:st=0:d=${f(fade)}:alpha=1,fade=out:st=${f(D - fade)}:d=${f(fade)}:alpha=1` : '';
  const w = Math.round(clip.width * b.size / 100);
  g.push(`[1:v]fps=${clip.fps},trim=0:${f(D)},setpts=PTS-STARTPTS,format=yuva420p,${key}scale=${w}:${clip.height}:force_original_aspect_ratio=decrease,` +
    `format=yuva420p,colorchannelmixer=aa=${b.opacity / 100}${fades},setpts=PTS+${S}/TB[ban]`);
  const X = `(W-w)*${b.x / 100}`, Y = `(H-h)*${b.y / 100}`;
  const k = `pow(1-min(1,max(0,(t-${S})/0.4)),3)`; // slides in over 0.4 s, easing out
  const x = { left: `${X}-(${X}+w)*${k}`, right: `${X}+(W-${X})*${k}` }[b.motion] || X;
  const y = { top: `${Y}-(${Y}+h)*${k}`, bottom: `${Y}+(H-${Y})*${k}` }[b.motion] || Y;
  g.push(`[${b.dim ? 'dimmed' : 'base'}][ban]overlay=x='${x}':y='${y}':eof_action=pass:${on},format=yuv420p[v]`);
  if (media.audio && b.volume) {
    g.push(`[1:a]atrim=0:${f(D)},asetpts=PTS-STARTPTS,volume=${b.volume / 100},aresample=48000,adelay=${Math.round(S * 1000)}:all=1[bs]`,
      '[snd]aresample=48000[s48]', '[s48][bs]amix=inputs=2:duration=first:normalize=0[a]');
  } else g.push('[snd]anull[a]');
  return { graph: g.join(';'), length: f(b.mode === 'overlay' ? T : S + D + (rest ? T - S : 0)) };
}

// Writes `output` (in cwd) = `input` with banner b on it.
export async function apply(b, input, output, cwd) {
  const file = mediaPath(b.id);
  if (!fs.existsSync(file)) throw fail(`The banner "${b.name}" was deleted.`);
  const [clip, media] = await Promise.all([probe(path.join(cwd, input)), probe(file)]);
  const { graph, length } = bannerGraph(b, clip, media);
  // The plain vp8/vp9 decoders drop WebM transparency; libvpx keeps it.
  const decoder = { vp8: ['-c:v', 'libvpx'], vp9: ['-c:v', 'libvpx-vp9'] }[media.codec] || [];
  const loop = b.kind === 'image' ? ['-loop', '1', '-framerate', String(clip.fps)] : ['-stream_loop', '-1'];
  await run('ffmpeg', ['-y', '-hide_banner', '-i', input, ...decoder, ...loop, '-t', String(b.seconds), '-i', file,
    '-f', 'lavfi', '-t', String(clip.duration), '-i', 'anullsrc=r=48000:cl=stereo', '-filter_complex', graph, '-map', '[v]', '-map', '[a]', '-t', String(length),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', output], { cwd });
}
