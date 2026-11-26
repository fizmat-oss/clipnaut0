// Reads posts from Clipnaut on this PC for the script on TikTok's page (a page script may not read localhost itself).
const SITE = 'http://localhost:5173';
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

// Remembers which post a tab was opened for: a TikTok sign-in on the way drops it from the address.
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!sender.tab) return false;
  const key = `tab${sender.tab.id}`;
  (async () => {
    // A link never turns on posting by itself: only this file does (see tick).
    if (m.open && UUID.test(m.open.id)) await chrome.storage.session.set({ [key]: { id: m.open.id, account: m.open.account } });
    const got = (await chrome.storage.session.get(key))[key];
    if (m.stage && got) await chrome.storage.session.set({ [key]: { ...got, stage: m.stage } });
    if (m.take && got && !got.auto) await chrome.storage.session.remove(key);
    if (m.result && got?.auto) await finish(got, m.result.error, sender.tab.id);
    return got || null;
  })().then(reply);
  return true; // replies later
});

// ---------- posting by itself ----------
const local = chrome.storage.local, GIVE_UP = 15 * 60000;
const call = async (path, body) => {
  const r = await fetch(SITE + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error);
  return j;
};
const note = (status) => local.set({ status: `${new Date().toLocaleString()}: ${status}` });

async function finish(job, error, tabId) {
  await local.remove('active');
  await chrome.storage.session.remove(`tab${tabId}`);
  await call('/api/ext/result', { id: job.id, account: job.account, error }).catch(() => {}); // Clipnaut notices the silence itself
  await note(error || 'Posted.');
  if (!error) chrome.tabs.remove(tabId).catch(() => {}); // a problem stays open to look at
}

let ticking = false;
async function tick() {
  if (ticking) return;
  ticking = true;
  try {
    const { on, account, active } = await local.get(['on', 'account', 'active']);
    if (active) {
      const open = await chrome.tabs.get(active.tabId).catch(() => null);
      const st = (await chrome.storage.session.get(`tab${active.tabId}`))[`tab${active.tabId}`];
      const sure = st && st.stage !== 'clicked' ? 'Nothing was posted.' : 'Look at TikTok first: it may already be there.';
      if (!open) await finish(active, `The TikTok window was closed. ${sure}`, active.tabId);
      else if (Date.now() - active.at > GIVE_UP) await finish(active, `TikTok's page did not finish: is ${active.account} signed in? ${sure}`, active.tabId);
      return;
    }
    if (!on || !account) return;
    const { id, account: name, version } = await call('/api/ext/next', { account, version: chrome.runtime.getManifest().version });
    // Clipnaut has a newer copy of this folder: load it, once per version.
    if (version && version !== chrome.runtime.getManifest().version && !id && (await local.get('updated')).updated !== version) { await local.set({ updated: version }); chrome.runtime.reload(); return; }
    if (!id) return;
    // Its own window, without taking the focus: pages in hidden tabs are slowed down.
    const w = await chrome.windows.create({ url: 'about:blank', focused: false, width: 1280, height: 900 });
    const tabId = w.tabs[0].id, job = { id, account: name };
    await chrome.storage.session.set({ [`tab${tabId}`]: { ...job, auto: true, stage: 'new' } });
    await local.set({ active: { ...job, tabId, at: Date.now() } });
    await chrome.tabs.update(tabId, { url: 'https://www.tiktok.com/tiktokstudio/upload' });
    await note('Posting now…');
  } catch (e) { await note(`Clipnaut could not be reached (${e.message}).`); } finally { ticking = false; }
}
chrome.alarms.create('tick', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(tick);

// Sends the caption, then the video in pieces (messages are limited to 64 MB).
chrome.runtime.onConnect.addListener((port) => port.onMessage.addListener(async ({ id }) => {
  try {
    if (!UUID.test(id)) throw new Error('Unknown post.');
    const get = async (path) => {
      const r = await fetch(SITE + path).catch(() => { throw new Error('Clipnaut is not running on this PC.'); });
      if (!r.ok) throw new Error('That post no longer exists in Clipnaut.');
      return r;
    };
    const post = (await (await get('/api/posts')).json()).posts.find((p) => p.id === id);
    if (!post) throw new Error('That post no longer exists in Clipnaut.');
    const caption = Object.values(post.tt || {}).find((o) => o.caption)?.caption || post.caption || post.title || '';
    const bytes = new Uint8Array(await (await get(`/api/posts/video?id=${id}`)).arrayBuffer());
    port.postMessage({ caption, title: post.title });
    for (let i = 0; i < bytes.length; i += 3e6) {
      let s = '';
      for (let j = i; j < Math.min(bytes.length, i + 3e6); j += 30000) s += String.fromCharCode(...bytes.subarray(j, Math.min(bytes.length, i + 3e6, j + 30000)));
      port.postMessage({ piece: btoa(s) });
    }
    port.postMessage({ done: true });
  } catch (e) { port.postMessage({ error: e.message }); }
}));
