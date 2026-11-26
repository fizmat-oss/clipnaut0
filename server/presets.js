// Saved looks (<data folder>/presets.json): subtitle style + clip options + AI video options under a name.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DATA } from './paths.js';

const FILE = path.join(DATA, 'presets.json');
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
export const list = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return []; throw e; } };
const save = (x) => { fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(x, null, 1)); fs.renameSync(`${FILE}.tmp`, FILE); };
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : undefined);

// The values are only handed back to the same forms; they are checked when a video is made. Saving under a used name replaces it.
export function add({ name, style, opts, made }) {
  const n = String(name || '').trim().slice(0, 40);
  if (!n) throw fail('Give the look a name.');
  if (!obj(style) || !obj(opts) || JSON.stringify([style, opts, made]).length > 8000) throw fail('That look could not be saved.');
  const all = list(), old = all.find((p) => p.name.toLowerCase() === n.toLowerCase());
  if (!old && all.length >= 50) throw fail('You can keep up to 50 looks.');
  const p = { id: old?.id || crypto.randomUUID(), name: n, style, opts, made: obj(made) || old?.made };
  save(old ? all.map((x) => (x.id === p.id ? p : x)) : [...all, p]);
  return list();
}
export function remove(id) { save(list().filter((p) => p.id !== id)); return list(); }
