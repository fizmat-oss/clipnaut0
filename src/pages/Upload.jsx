import { useEffect, useState } from 'react';
import { api, request } from '../api.js';
import { ErrorText } from '../ui.jsx';

const AUDIENCE = { PUBLIC_TO_EVERYONE: 'Everyone', MUTUAL_FOLLOW_FRIENDS: 'Friends', FOLLOWER_OF_CREATOR: 'Followers', SELF_ONLY: 'Only me' };
const at = (a) => `@${a.username.replace(/^@/, '')}`;

// XHR instead of fetch: it reports upload progress.
const send = (path, file, onProgress) => new Promise((resolve, reject) => {
  const xhr = new XMLHttpRequest();
  xhr.open('POST', path);
  xhr.setRequestHeader('Content-Type', file.type || 'video/mp4');
  xhr.upload.onprogress = (ev) => ev.lengthComputable && onProgress(Math.round((ev.loaded / ev.total) * 100));
  xhr.onload = () => {
    let body = {};
    try { body = JSON.parse(xhr.responseText || '{}'); } catch { /* not JSON */ }
    xhr.status < 300 ? resolve(body) : reject(new Error(body.error || `Upload failed (${xhr.status})`));
  };
  xhr.onerror = () => reject(new Error('Network error during upload'));
  xhr.send(file);
});

// TikTok wants a choice per account, so every selected account has its own options.
// template: for automations, where the caption and agreement come later, per video.
export function TikTokOptions({ account, o, set, template }) {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    api(`/api/tiktok/creator?id=${account.id}`).then((i) => { if (live) { setInfo(i); set({ ready: true }); } }, (e) => live && setError(e.message));
    return () => { live = false; };
  }, [account.id]);
  const allowed = info?.postingLimits?.interactionSettings || {};
  const f = (k) => (e) => set({ [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <fieldset><legend>TikTok {at(account)}</legend>
      {!template && <label>Caption<textarea rows="3" maxLength={2200} value={o.caption} onChange={f('caption')} /></label>}
      <ErrorText error={error} />
      {!info && !error && <p className="muted">Checking what this account allows…</p>}
      {info && (
        <>
          {info.creator?.canPostMore === false && <p className="error">TikTok says this account can't post more right now. Try again later.</p>}
          <label>Who can see it
            <select value={o.privacy} onChange={f('privacy')} required><option value="">Choose…</option>{(info.privacyLevels || []).map((l) => <option key={l.value} value={l.value}>{AUDIENCE[l.value] || l.label}</option>)}</select>
          </label>
          {[['comment', 'Allow comments'], ['duet', 'Allow duets'], ['stitch', 'Allow stitches']].map(([k, l]) => (
            <label key={k} className="check"><input type="checkbox" checked={o[k]} disabled={allowed[`allow_${k}`]?.enabled === false} onChange={f(k)} /> {l}</label>
          ))}
          {!template && <label className="check"><input type="checkbox" checked={o.consent} onChange={f('consent')} /> <span>I checked the video, it is not an ad, and I agree to <a href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" target="_blank" rel="noreferrer">TikTok's Music Usage Confirmation</a>. The video is sent through Zernio.</span></label>}
        </>
      )}
    </fieldset>
  );
}

export default function Upload({ params }) {
  const clip = params.get('clip');
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState(params.get('title') || '');
  const [description, setDescription] = useState(params.get('description') || '');
  const [tags, setTags] = useState(params.get('tags') || '');
  const [privacy, setPrivacy] = useState('private');
  const [kids, setKids] = useState(false);
  const [thumb, setThumb] = useState(params.get('thumb') || '');
  const seed = params.get('seed') || '1';
  const [channels, setChannels] = useState(null);
  const [tiktoks, setTiktoks] = useState([]);
  const [ttError, setTtError] = useState('');
  const [ytTo, setYtTo] = useState([]); // channel ids
  const [ttTo, setTtTo] = useState({}); // account id -> options
  const [progress, setProgress] = useState(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState([]);
  const [errors, setErrors] = useState([]);
  const caption = [title.replace(/ #Shorts$/, ''), tags.split(',').map((t) => t.trim().replace(/\s+/g, '')).filter(Boolean).map((t) => `#${t}`).join(' ')].filter(Boolean).join(' ');

  useEffect(() => {
    api('/api/settings').then((s) => {
      setChannels(s.youtubeAccounts);
      setYtTo(s.youtubeChannel ? [s.youtubeChannel.id] : []);
      if (s.zernioKey) api('/api/tiktok/accounts').then(setTiktoks, (e) => setTtError(e.message));
    }, (e) => { setChannels([]); setErrors([e.message]); });
  }, []);
  // Coming from the Shorts maker: load that clip as the file to post.
  useEffect(() => {
    if (!clip) return;
    const [id, i] = clip.split(':');
    request(`/api/shorts/file?id=${encodeURIComponent(id)}&clip=${encodeURIComponent(i)}`)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error('Could not load the clip.'))))
      .then((b) => setFile(new File([b], 'short.mp4', { type: 'video/mp4' })), (e) => setErrors([e.message]));
  }, [clip]);

  const [preview, setPreview] = useState('');
  useEffect(() => {
    if (!file) return undefined;
    const u = URL.createObjectURL(file);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const toggleTikTok = (id) => setTtTo((all) => {
    const { [id]: on, ...rest } = all;
    return on ? rest : { ...all, [id]: { privacy: '', caption, comment: false, duet: false, stitch: false, consent: false, ready: false } };
  });
  const setTt = (id) => (patch) => setTtTo((all) => (all[id] ? { ...all, [id]: { ...all[id], ...patch } } : all));
  const ttList = tiktoks.filter((a) => ttTo[a.id]), total = ytTo.length + ttList.length;

  // One account failing does not stop the others. Accounts that worked are unticked, so a retry never posts twice.
  async function post(e) {
    e.preventDefault();
    setErrors([]); setResults([]); setBusy(true);
    const problems = [], done = [];
    let n = 0;
    const step = (text) => { n++; setStatus(`${total > 1 ? `${n} of ${total}: ` : ''}${text}`); setProgress(0); };
    for (const c of channels.filter((x) => ytTo.includes(x.id))) {
      try {
        step(`Uploading to YouTube (${c.title})…`);
        const video = await send(`/api/youtube/upload?${new URLSearchParams({ channel: c.id, title, description, tags, privacy, kids: String(kids) })}`, file, setProgress);
        done.push({ where: `YouTube (${c.title})`, text: `as ${video.privacy}`, url: video.url });
        setYtTo((l) => l.filter((x) => x !== c.id));
        if (thumb.trim()) {
          setStatus('Generating and setting thumbnail…'); setProgress(null);
          await api('/api/youtube/thumbnail', { body: { videoId: video.id, prompt: thumb, seed, channel: c.id } }).catch((err) => problems.push(`${c.title}: video posted, but the thumbnail failed: ${err.message}`));
        }
      } catch (err) { problems.push(`YouTube (${c.title}): ${err.message}`); }
    }
    for (const a of ttList) {
      try {
        step(`Sending to TikTok (${at(a)})…`);
        const { ready, ...o } = ttTo[a.id];
        const r = await send(`/api/tiktok/post?${new URLSearchParams({ ...o, account: a.id })}`, file, setProgress);
        done.push({ where: `TikTok (${at(a)})`, text: r.status === 'published' ? '' : `(${r.status})`, url: r.url, tiktok: true });
        toggleTikTok(a.id);
      } catch (err) { problems.push(`TikTok (${at(a)}): ${err.message}`); }
    }
    setProgress(null); setStatus(''); setResults(done); setErrors(problems); setBusy(false);
  }

  if (!channels) return <p className="muted">Loading…</p>;
  const ready = file && total > 0 && (!ytTo.length || title.trim()) && ttList.every((a) => ttTo[a.id].ready && ttTo[a.id].privacy && ttTo[a.id].consent);

  return (
    <>
      <form className="form" onSubmit={post}>
        {clip ? <p className="notice">{file ? 'Your clip is attached.' : 'Loading your clip…'} YouTube treats vertical videos up to 3 minutes as Shorts.</p>
          : <label>Video file<input type="file" accept="video/*" required onChange={(e) => setFile(e.target.files[0] || null)} /></label>}
        {file && preview && <video className="post-preview" src={preview} controls preload="metadata" />}

        <fieldset disabled={busy}><legend>Post to</legend>
          {channels.map((c) => <label key={c.id} className="check"><input type="checkbox" checked={ytTo.includes(c.id)} onChange={(e) => setYtTo(e.target.checked ? [...ytTo, c.id] : ytTo.filter((x) => x !== c.id))} /> YouTube <span className="muted">{c.title}</span></label>)}
          {tiktoks.map((a) => <label key={a.id} className="check"><input type="checkbox" checked={!!ttTo[a.id]} onChange={() => toggleTikTok(a.id)} /> TikTok <span className="muted">{at(a)}</span></label>)}
          <ErrorText error={ttError} />
          <span><a href="#/settings">{channels.length || tiktoks.length ? 'Connect more accounts →' : 'Connect an account →'}</a></span>
        </fieldset>

        {ytTo.length > 0 && (
          <fieldset disabled={busy}><legend>YouTube</legend>
            <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} required /></label>
            <label>Description<textarea rows="5" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={5000} /></label>
            <label>Tags (comma separated)<input value={tags} onChange={(e) => setTags(e.target.value)} /></label>
            <label>Visibility
              <select value={privacy} onChange={(e) => setPrivacy(e.target.value)}><option value="private">Private</option><option value="unlisted">Unlisted</option><option value="public">Public</option></select>
            </label>
            <label className="check"><input type="checkbox" checked={kids} onChange={(e) => setKids(e.target.checked)} /> Made for kids</label>
            <label>AI thumbnail prompt (optional, generated and set after upload)
              <input value={thumb} onChange={(e) => setThumb(e.target.value)} placeholder="Leave empty to keep YouTube's auto thumbnail" />
            </label>
            <p className="actions"><a href={`#/ai-tools?topic=${encodeURIComponent(title)}`}>Write description/tags with AI →</a><a href="#/titles">Score your title →</a></p>
          </fieldset>
        )}
        {ttList.map((a) => <TikTokOptions key={a.id} account={a} o={ttTo[a.id]} set={setTt(a.id)} />)}
        <button disabled={!ready || busy}>{busy ? 'Posting…' : total > 1 ? `Post to ${total} accounts` : 'Post'}</button>
      </form>
      {progress !== null && <progress value={progress} max="100" aria-label="Upload progress">{progress}%</progress>}
      {status && <p className="muted" role="status">{status}{progress !== null ? ` ${progress}%` : ''}</p>}
      {errors.map((x) => <ErrorText key={x} error={x} />)}
      {results.map((r) => <p key={r.where} className="notice">Posted to <strong>{r.where}</strong> {r.text} {r.url ? <a href={r.url} target="_blank" rel="noreferrer">{r.url}</a> : r.tiktok && 'The link appears on your TikTok profile in a few minutes.'}</p>)}
    </>
  );
}
