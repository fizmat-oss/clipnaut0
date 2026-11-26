import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { CopyButton, ErrorText, useAction } from '../ui.jsx';

const NIM_URL = 'https://integrate.api.nvidia.com/v1';
const PLAIN = ['aiProvider', 'openaiBaseUrl', 'openaiModel', 'myChannel', 'cloudflareAccount', 'blockedWords']; // shown in full; '' clears them
const BASE_URLS = [
  [NIM_URL, 'NVIDIA NIM'], ['https://api.openai.com/v1', 'OpenAI'], ['https://api.groq.com/openai/v1', 'Groq'],
  ['https://openrouter.ai/api/v1', 'OpenRouter'], ['http://localhost:11434/v1', 'Ollama (local)'], ['http://localhost:1234/v1', 'LM Studio (local)'],
];

const Help = ({ text, link }) => <span className="muted">{text} {link && <a href={link} target="_blank" rel="noreferrer">Get one →</a>}</span>;

// How this PC helps: saved the moment they are switched.
// Open Clipnaut from a phone, and the Telegram bot.
function Phone() {
  const [r, setR] = useState(null);
  const [told, setTold] = useState('');
  const act = useAction();
  const load = () => api('/api/remote').then(setR);
  useEffect(() => { load().catch(() => {}); const t = setInterval(() => load().catch(() => {}), 5000); return () => clearInterval(t); }, []); // the link arrives a few seconds after switching on
  if (!r) return null;
  const go = (path, body = {}, done = '') => act.run(async () => { setR(await api(path, { body })); setTold(done); });
  return (
    <section className="panel form">
      <h2>Phone</h2>
      <label className="check"><input type="checkbox" disabled={act.loading} checked={r.on} onChange={(e) => go('/api/remote', { on: e.target.checked })} /> Open Clipnaut from my phone, anywhere</label>
      <p className="muted">Clipnaut stays on this PC; a secure link reaches it through the internet. The link holds a secret key: whoever has it can use Clipnaut, so keep it to yourself. This PC and Clipnaut must stay on.</p>
      {r.on && !r.link && <p className="muted" role="status"><span className="spinner" aria-hidden="true" /> Getting a link…</p>}
      {r.link && (
        <>
          <div className="row"><input readOnly value={r.link} aria-label="Phone link" onFocus={(e) => e.target.select()} /><CopyButton text={r.link} /></div>
          <div className="row">
            <button type="button" className="secondary small" disabled={act.loading} onClick={() => confirm('Make a new key? Links you shared before stop working, also on your phone.') && go('/api/remote/new-key', {}, 'New key made. Open the new link on your phone.')}>New key</button>
          </div>
          {r.fixed ? <p className="muted">✅ This address stays the same, so the phone app below keeps working.</p> : r.register && (
            <div className="notice warn">
              <p>The address changes each time the connection restarts. To keep it the same: open <a href={r.register} target="_blank" rel="noreferrer">this Serveo page</a> once, sign in with GitHub or Google, then press the button below.</p>
              <button type="button" className="secondary small" disabled={act.loading} onClick={() => go('/api/remote/reconnect', {}, 'Connecting again… the new address appears in a few seconds.')}>I signed in: connect again</button>
            </div>
          )}
          <details>
            <summary>Put Clipnaut on your phone's home screen</summary>
            <ol className="steps">
              <li>Open the link on your phone.</li>
              <li><strong>Android (Chrome):</strong> menu ⋮ → <strong>Add to Home screen</strong> (or <strong>Install app</strong>). <strong>iPhone (Safari):</strong> Share → <strong>Add to Home Screen</strong>.</li>
              <li>Open it from the new icon. On iPhone it asks once for the link: paste it.</li>
            </ol>
          </details>
        </>
      )}
      <p className="muted">{!r.telegram ? 'Add a Telegram bot token above to get the link and news in Telegram.' : r.waiting ? 'Telegram: send any message to your bot now to connect it.' : 'Telegram is connected.'}</p>
      {r.chat && (
        <div className="row">
          <button type="button" className="secondary small" disabled={act.loading} onClick={() => act.run(async () => { await api('/api/remote/test', { body: {} }); setTold('Sent. Look in Telegram.'); })}>Send a summary now</button>
          <button type="button" className="secondary small" disabled={act.loading} onClick={() => confirm('Disconnect this Telegram chat? The next message to the bot connects again.') && go('/api/remote/forget')}>Disconnect chat</button>
        </div>
      )}
      <span className="muted" role="status">{told}</span>
      <ErrorText error={act.error} />
    </section>
  );
}

function Pc({ saved, reload }) {
  const [auto, setAuto] = useState(null);
  const [told, setTold] = useState('');
  const act = useAction();
  useEffect(() => { api('/api/control').then((d) => setAuto(d.autostart), () => {}); }, []);
  const flip = (k, on) => act.run(async () => { await api('/api/settings', { body: { [k]: on ? 'on' : 'off' } }); await reload(); });
  return (
    <section className="panel form">
      <h2>This PC</h2>
      <label className="check"><input type="checkbox" disabled={act.loading} checked={saved.keepAwake === 'on'} onChange={(e) => flip('keepAwake', e.target.checked)} /> Keep the PC awake while Clipnaut runs <span className="muted">(the screen may still turn off)</span></label>
      <label className="check"><input type="checkbox" disabled={act.loading || auto === null} checked={!!auto} onChange={(e) => { const on = e.target.checked; act.run(async () => setAuto((await api('/api/control/autostart', { body: { on } })).autostart)); }} /> Start Clipnaut when Windows starts</label>
      <label className="check"><input type="checkbox" disabled={act.loading} checked={saved.alerts !== 'off'} onChange={(e) => flip('alerts', e.target.checked)} /> Show a Windows alert when something needs you</label>
      <div className="row"><button type="button" className="secondary small" disabled={act.loading} onClick={() => act.run(async () => { await api('/api/control/test-alert', { body: {} }); setTold('Sent. It should appear at the bottom right.'); })}>Try an alert</button><span className="muted" role="status">{told}</span></div>
      <ErrorText error={act.error} />
    </section>
  );
}

export default function Settings({ params }) {
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState({});
  const [models, setModels] = useState([]);
  const [msg, setMsg] = useState(params.get('connected') ? 'YouTube channel connected.' : params.get('tiktok') ? 'TikTok connected.' : '');
  const [tiktoks, setTiktoks] = useState(null);
  const { loading, error, run } = useAction();

  useEffect(() => { run(async () => setSaved(await api('/api/settings'))); }, []);
  useEffect(() => { if (saved?.zernioKey) api('/api/tiktok/accounts').then(setTiktoks, (e) => setMsg(e.message)); }, [saved?.zernioKey]);

  const value = (k) => draft[k] ?? saved[k] ?? '';
  const set = (k) => (e) => setDraft({ ...draft, [k]: e.target.value });

  // Empty secret boxes mean "keep the saved key"; empty plain fields mean "clear".
  async function persist() {
    const body = Object.fromEntries(Object.entries(draft).filter(([k, v]) => PLAIN.includes(k) || v.trim()));
    if (!Object.keys(body).length) return;
    setSaved({ ...saved, ...(await api('/api/settings', { body })) });
    setDraft({});
  }
  const save = (e) => { e.preventDefault(); run(async () => { await persist(); setMsg('Saved.'); }); };
  const loadModels = () => run(async () => { await persist(); setModels(await api('/api/ai/models')); });

  const change = (what, a, done) => run(async () => { setSaved({ ...saved, ...(await api(`/api/youtube/${what}`, { body: { id: a.id } })) }); setMsg(done); dispatchEvent(new Event('accounts')); });

  const Secret = ({ k, label, help, link }) => (
    <label>{label}
      <input type="password" autoComplete="off" value={draft[k] ?? ''} onChange={set(k)}
        placeholder={saved[k] ? `Saved (${saved[k]}). Paste a new one to replace it.` : 'Paste here'} />
      {(help || link) && <Help text={help} link={link} />}
    </label>
  );

  if (!saved) return <ErrorText error={error || params.get('error')} />;
  const provider = value('aiProvider') || 'claude';
  const canConnect = saved.googleClientId && saved.googleClientSecret;

  return (
    <>
      <p className="muted">Keys are stored on this computer only, in your home folder (not in OneDrive). The browser never sees them again after you save.</p>
      <form className="form" onSubmit={save}>
        <h2>YouTube</h2>
        {Secret({ k: 'youtubeApiKey', label: 'YouTube Data API key', help: 'Needed for keyword research, outliers, and channel analysis.', link: 'https://console.cloud.google.com/apis/library/youtube.googleapis.com' })}
        <label>Your channel
          <input value={value('myChannel')} onChange={set('myChannel')} placeholder="@yourhandle or https://www.youtube.com/@yourhandle" />
          <Help text={'Used by "My channel" in the Channel analyzer. No sign-in needed.'} />
        </label>

        <h2>AI</h2>
        <fieldset>
          <legend>AI provider (coach, AI writer, video ideas, thumbnail prompts)</legend>
          <label className="check"><input type="radio" name="provider" checked={provider === 'claude'} onChange={() => setDraft({ ...draft, aiProvider: 'claude' })} /> Claude (Anthropic)</label>
          <label className="check"><input type="radio" name="provider" checked={provider === 'openai'} onChange={() => setDraft({ ...draft, aiProvider: 'openai', openaiBaseUrl: value('openaiBaseUrl') || NIM_URL })} /> OpenAI-compatible (NVIDIA NIM, OpenAI, Groq, OpenRouter, Ollama…)</label>
        </fieldset>
        {provider === 'claude' ? (
          Secret({ k: 'anthropicApiKey', label: 'Claude API key', link: 'https://platform.claude.com/settings/keys' })
        ) : (
          <>
            <label>Base URL
              <input list="base-urls" value={value('openaiBaseUrl')} onChange={set('openaiBaseUrl')} placeholder={NIM_URL} />
              <datalist id="base-urls">{BASE_URLS.map(([u, n]) => <option key={u} value={u}>{n}</option>)}</datalist>
              <Help text="Pick one from the list or paste any OpenAI-compatible URL (ending in /v1)." />
            </label>
            {Secret({ k: 'openaiApiKey', label: 'API key', help: 'For NVIDIA NIM this starts with nvapi-.', link: 'https://build.nvidia.com' })}
            <label>Model
              <div className="row">
                <input list="ai-models" value={value('openaiModel')} onChange={set('openaiModel')} placeholder="e.g. nvidia/nemotron-3.5-lightning-30b-a3b" />
                <button type="button" className="secondary" disabled={loading} onClick={loadModels}>Load models</button>
              </div>
              <datalist id="ai-models">{models.map((m) => <option key={m} value={m} />)}</datalist>
              {models.length > 0 && <Help text={`${models.length} models available. Click the box to choose.`} />}
            </label>
          </>
        )}

        <h2>Images</h2>
        <label>Cloudflare Account ID
          <input value={value('cloudflareAccount')} onChange={set('cloudflareAccount')} placeholder="32 letters and numbers" autoComplete="off" />
          <Help text="On the same Cloudflare page as the token." />
        </label>
        {Secret({ k: 'cloudflareToken', label: 'Cloudflare Workers AI token', help: 'Best free images, used first. 10,000 free neurons a day; after that NVIDIA is used. Open Workers AI, then "Use REST API".', link: 'https://dash.cloudflare.com/?to=/:account/ai/workers-ai' })}
        {Secret({ k: 'pollinationsKey', label: 'Pollinations key (optional)', help: 'Only used when Cloudflare and NVIDIA are missing or down. Without either, thumbnails are limited to 1 image every 45 seconds.', link: 'https://enter.pollinations.ai' })}

        <h2>Posting to YouTube</h2>
        {Secret({ k: 'googleClientId', label: 'Google OAuth client ID', help: 'Needed only to post videos to your channel.', link: 'https://console.cloud.google.com/apis/credentials' })}
        {Secret({ k: 'googleClientSecret', label: 'Google OAuth client secret' })}
        <h2>TikTok</h2>
        {Secret({ k: 'zernioKey', label: 'Zernio API key', help: 'Needed to post to TikTok and see its analytics. Zernio is a separate service; its first 2 connected accounts are free.', link: 'https://zernio.com' })}
        <h2>Telegram</h2>
        {Secret({ k: 'telegramToken', label: 'Telegram bot token', help: 'In Telegram, write to @BotFather, send /newbot, and paste the token it gives here. Then send any message to your new bot: Clipnaut answers and from then on sends you the phone link, posts that went out, problems and a morning summary. Write /status to it any time.', link: 'https://t.me/BotFather' })}
        <h2>Safety</h2>
        <label>Words that must never be posted
          <input value={value('blockedWords')} onChange={set('blockedWords')} placeholder="word1, word2" />
          <span className="muted">A video that says or shows one of these waits for you instead of being posted. The guard also stops near-copies of earlier posts, silent or black videos, and AI mistakes.</span>
        </label>
        <button disabled={loading || !Object.keys(draft).length}>Save settings</button>
      </form>
      {msg && <p className="notice" role="status">{msg}</p>}
      <ErrorText error={error || params.get('error')} />

      <Phone />
      <Pc saved={saved} reload={() => api('/api/settings').then(setSaved)} />

      <section className="panel">
        <h2>TikTok account</h2>
        {!saved.zernioKey ? <p className="muted">Save a Zernio API key first.</p> : (
          <>
            {tiktoks?.length > 0 && <ul className="list accounts">{tiktoks.map((a) => <li key={a.id}><strong>@{a.username.replace(/^@/, '')}</strong></li>)}</ul>}
            <a className={tiktoks?.length ? 'button secondary small' : 'button'} href="/api/tiktok/connect">{tiktoks?.length ? 'Connect another account' : 'Connect TikTok'}</a>
            <p className="muted">To add a different account, log out of TikTok in this browser first, or TikTok reuses the one you are signed in to. Zernio's first 2 accounts are free; it charges for each one after that. Remove accounts in <a href="https://zernio.com/dashboard" target="_blank" rel="noreferrer">Zernio's dashboard</a>.</p>
          </>
        )}
      </section>

      <section className="panel">
        <h2>TikTok browser extension</h2>
        <p className="muted">Free, for any number of TikTok accounts. It puts the video and caption on TikTok's own upload page. It can also press Post by itself.</p>
        <ol className="steps">
          <li>In Chrome, open <code>chrome://extensions</code> and turn on <strong>Developer mode</strong> (top right).</li>
          <li>Press <strong>Load unpacked</strong> and choose the <code>extension</code> folder inside Clipnaut's folder.</li>
          <li>Sign in to TikTok in that Chrome. For another account, make another Chrome profile, do the same there, and open Clipnaut in it.</li>
          <li>In <a href="#/autopost">Auto post</a>, write the account under "TikTok in my browser". Then press <strong>Open in TikTok</strong> on a ready post, or do the next step once.</li>
          <li>To post by itself: press the extension's icon in Chrome, write that profile's account, and turn it on. In Auto post, tick <strong>Let the extension press Post for me</strong>. Keep that Chrome profile open at posting times.</li>
        </ol>
      </section>

      <section className="panel">
        <h2>YouTube channels</h2>
        {saved.youtubeAccounts.length > 0 ? (
          <>
            <ul className="list accounts">
              {saved.youtubeAccounts.map((a) => (
                <li key={a.id}>
                  <span className="row">{a.thumbnail && <img src={a.thumbnail} alt="" width="32" height="32" />}<strong>{a.title}</strong>{a.id === saved.youtubeChannel?.id && <span className="pill good">In use</span>}</span>
                  <span className="row">
                    {a.id !== saved.youtubeChannel?.id && <button className="secondary small" onClick={() => change('active', a, `Now using ${a.title}.`)}>Use</button>}
                    <button className="secondary small" onClick={() => confirm(`Disconnect ${a.title}?`) && change('disconnect', a, `${a.title} disconnected.`)}>Disconnect</button>
                  </span>
                </li>
              ))}
            </ul>
            <a className="button secondary small" href="/api/youtube/auth">Connect another channel</a>
            <p className="muted">Optimize, Analytics and Research work on the channel in use. Posting can go to any of them. To sign in with any Google account, with no test users and no sign-in that ends every 7 days, press <strong>Publish app</strong> once in <a href="https://console.cloud.google.com/auth/audience" target="_blank" rel="noreferrer">Google Auth Platform → Audience</a>. Google then shows "Google hasn't verified this app": press Advanced, then Go to your app.</p>
          </>
        ) : (
          <>
            <ol className="steps">
              <li>In <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">Google Cloud Credentials</a>, create an <strong>OAuth client ID</strong> of type <strong>Web application</strong>.</li>
              <li>Add this exact <strong>Authorized redirect URI</strong>: <code>{saved.redirectUri}</code></li>
              <li>In <a href="https://console.cloud.google.com/auth/audience" target="_blank" rel="noreferrer">Google Auth Platform → Audience</a>, press <strong>Publish app</strong>. Otherwise every account must be a test user, and each sign-in ends after 7 days.</li>
              <li>Paste the client ID and secret above, save, then connect.</li>
            </ol>
            {canConnect ? <a className="button" href="/api/youtube/auth">Connect YouTube</a>
              : <p className="muted">Save the client ID and secret first.</p>}
          </>
        )}
      </section>
    </>
  );
}
