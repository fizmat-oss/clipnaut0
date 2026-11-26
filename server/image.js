// Image generation. With a Cloudflare token: Workers AI FLUX.2-klein first. Then, with an NVIDIA key (nvapi-…): NVIDIA FLUX.2-klein (fast, free credits), or Pollinations when NVIDIA is down.
// Otherwise Pollinations: free without a key (1 image / 45 s per IP); an optional sk_ key lifts the limit.
import { getSettings } from './settings.js';

const fail = (message, status = 400) => Object.assign(new Error(message), { status });

// shortcut: in-memory, lost on restart; lets "Use when posting" upload the exact image picked (NVIDIA has no seeds)
const recent = new Map();

// many: part of a series (a video's scenes), so the model that uses less of the free daily amount goes first.
export async function imageBytes(prompt, seed = 1, width = 1280, height = 720, many = false) {
  prompt = (prompt || '').trim().slice(0, 800);
  if (!prompt) throw fail('Describe the image first.');
  const key = `${prompt}|${seed}|${width}x${height}`;
  if (recent.has(key)) return recent.get(key);
  const s = getSettings();
  const free = () => pollinations(prompt, seed, width, height, s.pollinationsKey);
  const img = (s.cloudflareToken && s.cloudflareAccount && await cloudflare(prompt, s.cloudflareAccount, s.cloudflareToken, height > width, many)) || (s.openaiApiKey?.startsWith('nvapi-')
    ? await nvidia(prompt, s.openaiApiKey, height > width).catch((e) => { if (e.status && e.status < 500) throw e; return free(); }) // timeouts and network errors have no status
    : await free());
  recent.set(key, img);
  if (recent.size > 40) recent.delete(recent.keys().next().value);
  return img;
}

// null when Cloudflare is down or today's free amount is used up: the next service takes over.
let usedUp = ''; // the UTC day whose free amount is gone: no need to ask again before it is renewed
async function cloudflare(prompt, account, token, tall, many) {
  if (!/^[0-9a-f]{32}$/i.test(account)) throw fail('The Cloudflare Account ID in Settings should be 32 letters and numbers.');
  const today = new Date().toISOString().slice(0, 10);
  if (usedUp === today + account) return null;
  let status;
  for (const model of many ? ['4b'] : ['9b', '4b']) { // the bigger model uses the free amount faster
    const body = new FormData();
    for (const [k, v] of Object.entries({ prompt, width: tall ? 768 : 1344, height: tall ? 1344 : 768 })) body.append(k, String(v));
    try {
      const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/@cf/black-forest-labs/flux-2-klein-${model}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body, signal: AbortSignal.timeout(40000) });
      const j = await res.json(), image = j.result?.image;
      status = res.status;
      if (res.ok && image) { const bytes = Buffer.from(image, 'base64'); return { type: bytes[0] === 0x89 ? 'image/png' : bytes[0] === 0x52 ? 'image/webp' : 'image/jpeg', bytes }; }
      if (status === 429 && /daily free allocation/i.test(JSON.stringify(j.errors))) { usedUp = today + account; return null; }
      console.warn(`Cloudflare klein-${model}: ${status} ${JSON.stringify(j.errors || '').slice(0, 200)}`);
    } catch (e) { status = 0; console.warn(`Cloudflare klein-${model}: ${e.message}`); }
  }
  if ([401, 403, 404].includes(status)) throw fail('Cloudflare rejected the token or Account ID. Check both in Settings; the token needs the Workers AI permission.');
  return null;
}

async function nvidia(prompt, apiKey, tall) {
  const res = await fetch('https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.2-klein-4b', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    // 1344x768 is the closest 16:9 size this model allows (sides must be 768-1344 in steps of 64).
    body: JSON.stringify({ prompt, width: tall ? 768 : 1344, height: tall ? 1344 : 768, steps: 4 }),
    signal: AbortSignal.timeout(30000),
  });
  const j = await res.json().catch(() => ({}));
  if (res.status === 401 || res.status === 403) throw fail('Your NVIDIA key was rejected for image generation. Check it in Settings.');
  if (res.status === 429) throw fail('NVIDIA image limit reached. Wait a minute and try again.', 429);
  const art = j.artifacts?.[0];
  if (!res.ok || !art?.base64) throw fail(`NVIDIA image error (${res.status}): ${JSON.stringify(j.detail || j).slice(0, 200)}`, 502);
  if (art.finishReason !== 'SUCCESS') throw fail('NVIDIA blocked this image prompt. Try different wording.', 422);
  return { type: 'image/jpeg', bytes: Buffer.from(art.base64, 'base64') };
}

async function pollinations(prompt, seed, width, height, key) {
  const params = new URLSearchParams({ width, height, seed: Number(seed) || 1, nologo: 'true' });
  const url = key
    ? `https://gen.pollinations.ai/image/${encodeURIComponent(prompt)}?${params}`
    : `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?${params}`;
  const res = await fetch(url, { headers: key ? { Authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(90000) })
    .catch(() => { throw fail('The image service is not responding. Try again in a few minutes.', 504); });
  const type = res.headers.get('content-type') || '';
  if (res.ok && type.startsWith('image/')) return { type, bytes: Buffer.from(await res.arrayBuffer()) };
  if ([402, 429, 503].includes(res.status)) {
    const wait = Number(res.headers.get('retry-after')) || 45;
    throw fail(key
      ? `Image service is busy. Try again in ${wait} seconds.`
      : `Free image limit: 1 image every 45 seconds. Try again in about ${wait} seconds, or add an NVIDIA key in Settings for fast, unlimited images.`, 429);
  }
  if (res.status === 401) throw fail('Your Pollinations key was rejected. Use an sk_ key from enter.pollinations.ai.', 400);
  throw fail(`Image service error (${res.status}). Try again in a moment.`, 502);
}
