import { spawn } from 'node:child_process';

const fail = (message, status = 400) => Object.assign(new Error(message), { status });

// log: also return what the program reported (ffmpeg's measuring filters write there).
export function run(cmd, args, { cwd, log } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd, windowsHide: true });
    let out = '', err = '';
    p.stdout.on('data', (c) => (out += c));
    p.stderr.on('data', (c) => { err = log ? err + c : (err + c).slice(-4000); });
    p.on('error', (e) => reject(e.code === 'ENOENT' ? fail(`${cmd} is not installed. Run: winget install ${cmd === 'yt-dlp' ? 'yt-dlp.yt-dlp' : 'Gyan.FFmpeg'}, then restart Clipnaut.`, 500) : e));
    p.on('close', (code) => (code === 0 ? resolve(log ? out + err : out) : reject(fail(`${cmd} failed: ${err.trim().split('\n').slice(-3).join(' ')}`, 500))));
  });
}
