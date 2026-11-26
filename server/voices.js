// Voice cloning through the VoiceStudio desktop app's local API (http://127.0.0.1:3900).
// Voice packs = VoiceStudio profiles. Generated clips are saved here, in <data folder>/clips.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DATA } from './paths.js';

const DIR = path.join(DATA, 'clips');
const INDEX = path.join(DIR, 'clips.json');
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const ID = /^[\w-]{1,64}$/;
export const checkId = (id) => { if (!ID.test(id || '')) throw fail('Invalid id'); return id; };

function baseUrl() {
  try {
    return JSON.parse(fs.readFileSync(path.join(process.env.APPDATA || '', 'VoiceStudio', 'backend.json'), 'utf8')).url;
  } catch { return 'http://127.0.0.1:3900'; }
}

// multipart/form-data body from { field: string | { filename, type, data: Buffer } }.
export function multipart(fields) {
  const boundary = `----growthlab${crypto.randomUUID()}`;
  const parts = Object.entries(fields).filter(([, v]) => v != null).map(([k, v]) => Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"` +
      (typeof v === 'object' ? `; filename="${v.filename}"\r\nContent-Type: ${v.type}` : '') + '\r\n\r\n'),
    typeof v === 'object' ? v.data : Buffer.from(String(v)),
    Buffer.from('\r\n'),
  ]));
  return { body: Buffer.concat([...parts, Buffer.from(`--${boundary}--\r\n`)]), type: `multipart/form-data; boundary=${boundary}` };
}

// node:http instead of fetch: CPU generation can take far longer than fetch's 5-minute header timeout.
export function vs(method, p, { body, type } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(new URL(p, baseUrl()), { method, headers: body ? { 'Content-Type': type, 'Content-Length': body.length } : {} }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        if (res.statusCode < 300) return resolve({ headers: res.headers, body: buf });
        let detail;
        try { detail = JSON.parse(buf).detail; } catch { detail = buf.toString().slice(0, 200); }
        reject(fail(`VoiceStudio: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`, 502));
      });
    });
    req.on('error', (e) => reject(e.code === 'ECONNREFUSED'
      ? fail('VoiceStudio is not running. Open the VoiceStudio app on this PC and try again.', 503) : e));
    if (body) req.write(body);
    req.end();
  });
}
const json = async (...a) => JSON.parse((await vs(...a)).body);

export async function status() {
  try { return { running: true, ...(await json('GET', '/health')) }; } catch (e) {
    if (e.status === 503) return { running: false };
    throw e;
  }
}

export async function listPacks() {
  return (await json('GET', '/profiles')).map((p) => ({
    id: p.id, name: p.name, kind: p.kind, demo: !!p.is_demo, language: p.language,
    consent: p.consent_basis || (p.is_demo ? 'demo' : ''), createdAt: p.created_at,
  }));
}

export async function createPack({ name, basis, refText, audio, type }) {
  name = (name || '').trim().slice(0, 60);
  if (!name) throw fail('Give the voice pack a name.');
  if (!['own_voice', 'speaker_permission'].includes(basis)) throw fail('Confirm this is your voice or that you have the speaker\'s permission.');
  if (!audio?.length) throw fail('Record or upload a voice sample first.');
  const form = multipart({
    name, kind: 'clone', language: 'Auto', ref_text: (refText || '').trim().slice(0, 2000),
    ref_audio: { filename: `${crypto.randomUUID()}.wav`, type: type || 'audio/wav', data: audio },
  });
  const p = await json('POST', '/profiles', form);
  const body = Buffer.from(JSON.stringify({ basis }));
  await vs('POST', `/profiles/${p.id}/attestation`, { body, type: 'application/json' });
  return { id: p.id, name: p.name };
}

export const deletePack = (id) => vs('DELETE', `/profiles/${checkId(id)}`);
export const packAudio = async (id) => (await vs('GET', `/profiles/${checkId(id)}/audio`));

// ---- Clips (saved on the site) ----

function readClips() {
  try { return JSON.parse(fs.readFileSync(INDEX, 'utf8')); } catch { return []; }
}
function writeClips(list) {
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(INDEX, JSON.stringify(list, null, 1));
}
function updateClip(id, patch) {
  writeClips(readClips().map((c) => (c.id === id ? { ...c, ...patch } : c)));
}

// Clips still "generating" from before a restart will never finish.
const stale = readClips();
if (stale.some((c) => c.status === 'generating')) {
  writeClips(stale.map((c) => (c.status === 'generating' ? { ...c, status: 'error', error: 'Interrupted: the app was restarted.' } : c)));
}

export const listClips = () => readClips();

let queue = Promise.resolve(); // one generation at a time; VoiceStudio on CPU can't do more

export async function createClip({ packId, text, speed }) {
  checkId(packId);
  text = (text || '').trim();
  if (!text) throw fail('Write a script first.');
  if (text.length > 5000) throw fail('Scripts can be up to 5,000 characters.');
  speed = Math.min(1.5, Math.max(0.5, Number(speed) || 1));
  const pack = (await listPacks()).find((p) => p.id === packId);
  if (!pack) throw fail('That voice pack no longer exists.', 404);

  const clip = { id: crypto.randomUUID(), packId, packName: pack.name, text, speed, status: 'generating', createdAt: Date.now() };
  writeClips([clip, ...readClips()]);
  queue = queue.then(async () => {
    try {
      const res = await vs('POST', '/generate', multipart({ text, profile_id: packId, speed, language: 'Auto' }));
      fs.writeFileSync(path.join(DIR, `${clip.id}.wav`), res.body);
      updateClip(clip.id, { status: 'done', duration: Number(res.headers['x-audio-duration']) || null, genSeconds: Number(res.headers['x-gen-time']) || null });
    } catch (e) {
      updateClip(clip.id, { status: 'error', error: e.message });
    }
  });
  return clip;
}

export function clipFile(id) {
  const file = path.join(DIR, `${checkId(id)}.wav`);
  if (!fs.existsSync(file)) throw fail('Clip not found', 404);
  return file;
}

export function deleteClip(id) {
  checkId(id);
  const clip = readClips().find((c) => c.id === id);
  if (clip?.status === 'generating') throw fail('Wait until this clip finishes generating.');
  fs.rmSync(path.join(DIR, `${id}.wav`), { force: true });
  writeClips(readClips().filter((c) => c.id !== id));
}
