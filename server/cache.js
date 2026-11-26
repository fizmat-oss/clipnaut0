// One-day cache on disk: YouTube searches cost quota, so restarts must not repeat them.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DATA } from './paths.js';

const FILE = path.join(DATA, 'cache.json');
const DAY = 86400000;
let data = {};
try { data = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { /* first run */ }
const pending = new Map(); // same request twice at once: fetch once

export const peek = (key) => (data[key] && Date.now() - data[key].at < DAY ? data[key].value : undefined);

export function cached(key, fn) {
  const hit = peek(key);
  if (hit !== undefined) return hit;
  if (!pending.has(key)) {
    pending.set(key, Promise.resolve().then(fn).then((value) => {
      data[key] = { at: Date.now(), value };
      data = Object.fromEntries(Object.entries(data).filter(([, v]) => Date.now() - v.at < DAY));
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      fs.writeFileSync(FILE, JSON.stringify(data));
      return value;
    }).finally(() => pending.delete(key)));
  }
  return pending.get(key);
}
