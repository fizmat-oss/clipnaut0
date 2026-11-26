// Where Clipnaut keeps its data. Earlier versions used ~/.vidiq-clone, which is kept wherever it already exists.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const old = path.join(os.homedir(), '.vidiq-clone');
export const DATA = process.env.CLIPNAUT_HOME || (fs.existsSync(old) ? old : path.join(os.homedir(), '.clipnaut'));
fs.mkdirSync(DATA, { recursive: true });
