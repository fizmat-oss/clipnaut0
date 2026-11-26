import { useEffect, useRef, useState } from 'react';
import { api, request } from '../api.js';
import { ErrorText, useAction } from '../ui.jsx';
import { toWav } from '../wav.js';

const SAMPLE_LINE = 'The quick brown fox jumps over the lazy dog. I am recording this sample so my voice can be cloned for my videos.';

function Recorder({ onAudio }) {
  const [rec, setRec] = useState(null);
  const [secs, setSecs] = useState(0);
  const timer = useRef();

  async function start() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mr = new MediaRecorder(stream), chunks = [];
    mr.ondataavailable = (e) => chunks.push(e.data);
    mr.onstop = () => { stream.getTracks().forEach((t) => t.stop()); onAudio(new Blob(chunks, { type: mr.mimeType })); };
    mr.start();
    setRec(mr); setSecs(0);
    timer.current = setInterval(() => setSecs((s) => s + 1), 1000);
  }
  function stop() { rec.stop(); setRec(null); clearInterval(timer.current); }
  useEffect(() => () => clearInterval(timer.current), []);

  return rec
    ? <button type="button" className="danger" onClick={stop}>■ Stop recording ({secs}s)</button>
    : <button type="button" className="secondary" onClick={() => start().catch((e) => alert(`Microphone unavailable: ${e.message}`))}>● Record</button>;
}

function NewPack({ onCreated }) {
  const [name, setName] = useState('');
  const [sample, setSample] = useState(null); // { blob, seconds, url }
  const [refText, setRefText] = useState('');
  const [basis, setBasis] = useState('');
  const { loading, error, run } = useAction();

  const takeAudio = (blob) => run(async () => {
    const wav = await toWav(blob).catch(() => { throw new Error('Could not read that audio file. Try WAV, MP3, or M4A.'); });
    setSample({ ...wav, url: URL.createObjectURL(wav.blob) });
  });

  const create = (e) => {
    e.preventDefault();
    run(async () => {
      const qs = new URLSearchParams({ name, basis, refText });
      const res = await request(`/api/voices/packs?${qs}`, { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: sample.blob });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      setName(''); setSample(null); setRefText(''); setBasis('');
      onCreated(body);
    });
  };

  return (
    <form className="form panel" onSubmit={create}>
      <h2>New voice pack</h2>
      <label>Name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. My voice" maxLength={60} required /></label>
      <div className="voice-sample">
        <strong>Voice sample</strong>
        <span className="muted">10–30 seconds of clear speech, one speaker, no music. Read this if you like: “{SAMPLE_LINE}”</span>
        <div className="row">
          <Recorder onAudio={takeAudio} />
          <label className="button secondary">Upload file<input type="file" accept="audio/*" hidden onChange={(e) => e.target.files[0] && takeAudio(e.target.files[0])} /></label>
        </div>
        {sample && (
          <>
            <audio controls src={sample.url} />
            <span className={sample.seconds < 5 || sample.seconds > 60 ? 'error' : 'muted'}>
              {sample.seconds.toFixed(1)} s{sample.seconds < 5 ? ': too short, record at least 10 seconds' : sample.seconds > 60 ? ': long samples are slower, 10–30 s is best' : ''}
            </span>
          </>
        )}
      </div>
      <label>What you said in the sample (optional, improves quality)
        <textarea rows="2" value={refText} onChange={(e) => setRefText(e.target.value)} placeholder="Type the exact words from the recording" />
      </label>
      <fieldset>
        <legend>Permission</legend>
        <label className="check"><input type="radio" name="basis" checked={basis === 'own_voice'} onChange={() => setBasis('own_voice')} /> This is my own voice</label>
        <label className="check"><input type="radio" name="basis" checked={basis === 'speaker_permission'} onChange={() => setBasis('speaker_permission')} /> I have the speaker's permission to clone their voice</label>
      </fieldset>
      <button disabled={loading || !name.trim() || !sample || sample.seconds < 3 || !basis}>{loading ? 'Creating…' : 'Create voice pack'}</button>
      <ErrorText error={error} />
    </form>
  );
}

export default function Voices() {
  const [vs, setVs] = useState(null);
  const [packs, setPacks] = useState([]);
  const [clips, setClips] = useState([]);
  const [packId, setPackId] = useState('');
  const [script, setScript] = useState('');
  const [speed, setSpeed] = useState(1);
  const { loading, error, run } = useAction();

  const loadPacks = async () => {
    const list = await api('/api/voices/packs');
    setPacks(list);
    setPackId((cur) => cur || list.find((p) => !p.demo)?.id || list[0]?.id || '');
  };
  const loadClips = async () => setClips(await api('/api/voices/clips'));

  useEffect(() => {
    run(async () => {
      const s = await api('/api/voices/status');
      setVs(s);
      await loadClips();
      if (s.running) await loadPacks();
    });
  }, []);

  // Poll while anything is generating.
  const generating = clips.some((c) => c.status === 'generating');
  useEffect(() => {
    if (!generating) return;
    const t = setInterval(() => loadClips().catch(() => {}), 5000);
    return () => clearInterval(t);
  }, [generating]);

  // Seconds of work per second of speech, from past clips on this machine.
  const done = clips.filter((c) => c.genSeconds && c.duration);
  const ratio = done.length ? done.reduce((s, c) => s + c.genSeconds / c.duration, 0) / done.length : 15;
  const estMinutes = Math.max(1, Math.round((script.trim().length / 15) * ratio / 60)); // ~15 characters per spoken second

  const generate = () => run(async () => {
    await api('/api/voices/clips', { body: { packId, text: script, speed } });
    await loadClips();
  });

  if (!vs) return <ErrorText error={error} />;
  if (!vs.running) {
    return (
      <div className="notice">
        <p><strong>VoiceStudio isn't running.</strong> Open the VoiceStudio app on this PC (Start menu → VoiceStudio), wait until it finishes loading, then reload this page.</p>
        <button onClick={() => location.reload()}>Reload</button>
      </div>
    );
  }

  return (
    <>
      <p className="muted">
        Powered by VoiceStudio on this PC ({vs.device === 'cpu' ? 'CPU: about ' + Math.round(ratio) + '× slower than real time' : vs.device}).
        Everything stays on your computer. Only clone voices you own or have permission to use.
      </p>
      <div className="cols voice-cols">
        <div>
          <NewPack onCreated={(p) => run(async () => { await loadPacks(); setPackId(p.id); })} />
          <section className="panel">
            <h2>Your voice packs</h2>
            <ul className="list">
              {packs.map((p) => (
                <li key={p.id}>
                  <span>{p.name}{p.demo && <span className="muted"> (demo)</span>}</span>
                  <span className="row">
                    <audio controls preload="none" src={`/api/voices/packs/audio?id=${p.id}`} aria-label={`${p.name} reference sample`} />
                    {!p.demo && <button className="secondary small" onClick={() => confirm(`Delete voice pack "${p.name}"? This removes it from VoiceStudio too.`) &&
                      run(async () => { await api(`/api/voices/packs?id=${p.id}`, { method: 'DELETE' }); setPackId(''); await loadPacks(); })}>Delete</button>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <div>
          <section className="panel form">
            <h2>Make speech</h2>
            <label>Voice<select value={packId} onChange={(e) => setPackId(e.target.value)}>
              {packs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select></label>
            <label>Script<textarea rows="6" value={script} onChange={(e) => setScript(e.target.value)} maxLength={5000} placeholder="Type what the voice should say…" /></label>
            <label>Speed: {speed.toFixed(1)}×<input type="range" min="0.7" max="1.3" step="0.1" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} /></label>
            <button disabled={loading || !packId || !script.trim()} onClick={generate}>Generate voice</button>
            {script.trim() && <span className="muted">{script.length} characters · roughly {estMinutes} min on this PC</span>}
            <ErrorText error={error} />
          </section>
          <section className="panel">
            <h2>Saved clips</h2>
            {!clips.length && <p className="muted">Generated clips appear here and stay saved.</p>}
            <ul className="clips">
              {clips.map((c) => (
                <li key={c.id}>
                  <div className="muted">{c.packName} · {new Date(c.createdAt).toLocaleString()}{c.duration ? ` · ${c.duration.toFixed(1)} s` : ''}</div>
                  <p>{c.text.length > 220 ? c.text.slice(0, 220) + '…' : c.text}</p>
                  {c.status === 'generating' && <p className="muted" role="status">⏳ Generating… (this page updates by itself)</p>}
                  {c.status === 'error' && <p className="error">{c.error}</p>}
                  <div className="row">
                    {c.status === 'done' && <>
                      <audio controls preload="none" src={`/api/voices/clips/audio?id=${c.id}`} />
                      <a className="button secondary small" href={`/api/voices/clips/audio?id=${c.id}`} download={`${c.packName}-${c.id.slice(0, 8)}.wav`}>Download</a>
                    </>}
                    {c.status !== 'generating' && <button className="secondary small" onClick={() => run(async () => { await api(`/api/voices/clips?id=${c.id}`, { method: 'DELETE' }); await loadClips(); })}>Delete</button>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
