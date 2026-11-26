// On TikTok's upload page: adds the Clipnaut video and caption. It presses Post only for jobs the extension opened
// by itself (turned on in its popup and agreed to in Clipnaut). Any question or check from TikTok stops it.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, seconds) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(500)) { const x = fn(); if (x) return x; }
  return null;
}

function panel() {
  const host = document.createElement('div'), root = host.attachShadow({ mode: 'closed' });
  host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647';
  root.innerHTML = `<style>div{font:14px/1.45 system-ui,sans-serif;background:#151a23;color:#eef;padding:14px;border-radius:12px;width:290px;box-shadow:0 6px 30px #0008}
    b{display:block;margin-bottom:4px}textarea{width:100%;box-sizing:border-box;margin:8px 0;height:70px;background:#0c1017;color:#eef;border:1px solid #334;border-radius:8px;padding:6px}
    button{background:#2b6cff;color:#fff;border:0;border-radius:8px;padding:6px 10px;margin-right:6px;cursor:pointer}</style>
    <div role="status"><b>Clipnaut</b><span></span><textarea readonly hidden aria-label="Caption"></textarea><button hidden>Copy caption</button><button>Close</button></div>`;
  const [copy, close] = root.querySelectorAll('button'), text = root.querySelector('textarea');
  copy.onclick = () => navigator.clipboard.writeText(text.value).then(() => { copy.textContent = 'Copied'; });
  close.onclick = () => host.remove();
  document.documentElement.append(host);
  return { say: (t) => { root.querySelector('span').textContent = t; }, caption: (t) => { text.value = t; text.hidden = copy.hidden = false; } };
}

const load = (id) => new Promise((ok, no) => {
  const port = chrome.runtime.connect(), parts = [];
  let post;
  port.onMessage.addListener((m) => {
    if (m.error) return no(new Error(m.error));
    if (m.piece) return parts.push(Uint8Array.from(atob(m.piece), (c) => c.charCodeAt(0)));
    if (!m.done) { post = m; return undefined; }
    port.disconnect();
    // TikTok starts the caption with the file's name, so the file is named after the caption.
    const name = post.caption.replace(/[\\/:*?"<>|\s]+/g, ' ').trim().slice(0, 150) || 'video';
    return ok({ ...post, file: new File(parts, `${name}.mp4`, { type: 'video/mp4' }) });
  });
  port.onDisconnect.addListener(() => no(new Error('The extension was reloaded. Refresh this page.')));
  port.postMessage({ id });
});

const EDITOR = () => document.querySelector('[contenteditable="true"]');
const flat = (s) => s.replace(/\s+/g, '');
async function fillCaption(text) {
  // It appears once the video is added; TikTok first puts the file name in it.
  const box = await until(EDITOR, 120);
  if (!box) return false;
  const ok = () => flat(box.textContent) === flat(text); // exactly: never the caption twice, or after the file name
  if (await until(ok, 8)) return true; // TikTok's own start text is already right
  for (const put of [
    () => { const d = new DataTransfer(); d.setData('text/plain', text); box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); },
    () => document.execCommand('insertText', false, text),
  ]) {
    box.focus();
    getSelection().selectAllChildren(box);
    await wait(300); // the editor notices the selection a moment later
    put();
    await wait(1000);
    if (ok()) return true;
  }
  return false;
}

// The name TikTok's page says is signed in, or null when it does not say.
function signedIn() {
  for (const s of document.querySelectorAll('script[type="application/json"]')) {
    const m = /"(?:user|userInfo|user_info)"\s*:\s*\{[^{}]*?"uniqueId"\s*:\s*"([^"]+)"/.exec(s.textContent);
    if (m) return m[1];
  }
  return null;
}
const same = (a, b) => a.replace(/^@/, '').toLowerCase() === b.replace(/^@/, '').toLowerCase();
const POST = /^(post|опубликовать|publicar|veröffentlichen|posten|publier)$/i; // the button's own mark is tried first
const postButton = () => document.querySelector('button[data-e2e="post_video_button"]') || [...document.querySelectorAll('button')].find((b) => POST.test(b.textContent.trim()));
const ready = (b) => b && !b.disabled && b.getAttribute('aria-disabled') !== 'true' && b.getAttribute('data-disabled') !== 'true';
const sent = () => /^\/(tiktokstudio|creator-center)\/content/.test(location.pathname); // where TikTok goes after posting

async function pressPost(p, caption) {
  p.say('Waiting for TikTok to take the video, then posting…');
  if (!await until(() => ready(postButton()), 600)) throw new Error("TikTok's Post button was not found or stayed off. Nothing was posted.");
  await wait(3000);
  const b = postButton();
  if (flat(EDITOR()?.textContent || '') !== flat(caption)) throw new Error('TikTok changed the caption. Nothing was posted.');
  if (!ready(b)) throw new Error("TikTok's Post button turned off again. Nothing was posted.");
  // Noted first, so it can never be pressed twice; no answer means the time limit ended this job.
  if (!await chrome.runtime.sendMessage({ stage: 'clicked' })) throw new Error('This took too long. Nothing was posted.');
  b.click();
  if (!await until(sent, 120)) throw new Error('Post was pressed, but TikTok did not confirm it or asked a question. Look at the open TikTok window.');
}
const report = (error) => chrome.runtime.sendMessage({ result: { error } });

async function run({ id, account, auto }) {
  const p = panel();
  try {
    p.say('Getting the video from Clipnaut…');
    const post = await load(id);
    p.caption(post.caption);
    const input = await until(() => document.querySelector('input[type="file"][accept*="video"]') || document.querySelector('input[type="file"]'), 60);
    if (!input) throw new Error('TikTok\'s upload box was not found. Add the video by hand; the caption is below.');
    const add = () => { const d = new DataTransfer(); d.items.add(post.file); input.files = d.files; input.dispatchEvent(new Event('change', { bubbles: true })); };
    // The page must be listening before the video is added; once more if it was not.
    await until(() => document.readyState === 'complete', 60);
    await wait(2000);
    add();
    if (!await until(() => EDITOR() || !input.isConnected, 10)) add();
    p.say('Video added. Filling the caption…');
    const done = await fillCaption(post.caption);
    if (auto) {
      if (!done) throw new Error('The caption could not be filled. Nothing was posted.');
      const name = signedIn();
      if (name && !same(name, account)) throw new Error(`Signed in as ${name}, not ${account}. Nothing was posted.`);
      // TikTok can put the file's name back while it takes the video: look again, and fill it once more if needed.
      await until(() => ready(postButton()), 600);
      if (!await fillCaption(post.caption)) throw new Error('The caption could not be filled. Nothing was posted.');
      await pressPost(p, post.caption);
      await report();
      return;
    }
    p.say(`${done ? 'Ready.' : 'The caption could not be filled: copy it from here.'} Check the video${account ? ` and that you are signed in as ${account}` : ''}, then press Post yourself. Afterwards press "I posted it" in Clipnaut.`);
  } catch (e) { p.say(e.message); if (auto) report(e.message); }
}

(async () => {
  const h = new URLSearchParams(location.hash.slice(1)), id = h.get('growthlab');
  if (id) await chrome.runtime.sendMessage({ open: { id, account: (h.get('account') || '').slice(0, 60) } });
  if (sent()) {
    const job = await chrome.runtime.sendMessage({});
    if (job?.auto && job.stage === 'clicked') report();
    return;
  }
  if (!/^\/(tiktokstudio|creator-center)\/upload/.test(location.pathname)) return;
  const job = await chrome.runtime.sendMessage({ take: true });
  if (!job) return;
  if (job.auto && job.stage === 'clicked') return; // the page reloaded after Post: wait for TikTok or the time limit
  run(job);
})();
