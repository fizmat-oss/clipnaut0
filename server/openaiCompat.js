// Any OpenAI-compatible chat API (NVIDIA NIM, OpenAI, Groq, OpenRouter, Ollama, LM Studio…).
import { getSettings } from './settings.js';

export const NIM_URL = 'https://integrate.api.nvidia.com/v1';
// Free on NVIDIA and a much better writer than the small models; used where quality matters most.
export const strongModel = () => ((getSettings().openaiBaseUrl || NIM_URL).startsWith(NIM_URL) ? 'nvidia/nemotron-3-ultra-550b-a55b' : null);
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

function config() {
  const s = getSettings();
  const baseUrl = (s.openaiBaseUrl || NIM_URL).replace(/\/+$/, '');
  if (!s.openaiApiKey) throw fail('Add your OpenAI-compatible API key on the Settings page.');
  if (!s.openaiModel) throw fail('Choose a model for the OpenAI-compatible provider on the Settings page.');
  return { baseUrl, apiKey: s.openaiApiKey, model: s.openaiModel };
}

async function request(path, init, cfg) {
  let res;
  try {
    res = await fetch(`${cfg.baseUrl}${path}`, { ...init, headers: { Authorization: `Bearer ${cfg.apiKey}`, 'Content-Type': 'application/json' } });
  } catch (e) {
    throw fail(`Could not reach ${cfg.baseUrl}: ${e.cause?.message || e.message}`, 502);
  }
  if (res.status === 401 || res.status === 403) throw fail('Your OpenAI-compatible API key was rejected. Check it on the Settings page.');
  if (!res.ok) {
    const body = await res.text();
    let detail = body.slice(0, 300);
    try { const j = JSON.parse(body); detail = j.error?.message || j.detail || j.message || detail; } catch {}
    throw fail(`AI provider error (${res.status}): ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`, res.status === 429 ? 429 : 502);
  }
  return res;
}

export async function listModels() {
  const cfg = { ...config(), model: '' };
  const j = await (await request('/models', {}, cfg)).json();
  return (j.data || []).map((m) => m.id).sort();
}

// Streams so slow providers never hit fetch's header timeout. onText gets each chunk; returns the full text.
export async function chat({ system, messages, onText = () => {}, model, signal }) {
  const cfg = { ...config(), ...(model && { model }) };
  const res = await request('/chat/completions', {
    method: 'POST', signal,
    body: JSON.stringify({ model: cfg.model, stream: true, max_tokens: 8000, messages: [{ role: 'system', content: system }, ...messages],
      // Nemotron can spend the whole token budget thinking and return nothing.
      ...(/nemotron/i.test(cfg.model) && { chat_template_kwargs: { enable_thinking: false } }) }),
  }, cfg);
  let buf = '', full = '';
  const decoder = new TextDecoder();
  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop();
    for (const line of lines) {
      const data = line.replace(/^data:\s*/, '').trim();
      if (!line.startsWith('data:') || !data || data === '[DONE]') continue;
      let delta;
      try { delta = JSON.parse(data).choices?.[0]?.delta?.content; } catch { continue; }
      if (delta) { full += delta; onText(delta); }
    }
  }
  if (!full.trim()) throw fail('The AI model returned an empty answer. Try again or pick another model in Settings.', 502);
  return full;
}

// Models without guaranteed JSON mode: take the outermost {...}, ignoring <think> blocks and ``` fences.
export function parseJsonReply(text, schema) {
  const clean = text.replace(/<think>[\s\S]*?<\/think>/g, '');
  const start = clean.indexOf('{'), end = clean.lastIndexOf('}');
  let value;
  try { value = JSON.parse(clean.slice(start, end + 1)); } catch { value = undefined; }
  const parsed = start >= 0 && value !== undefined ? schema.safeParse(value) : { success: false };
  if (!parsed.success) throw Object.assign(fail('The AI model returned an answer in the wrong format. Try again or pick a stronger model in Settings.', 502), { badFormat: true });
  return parsed.data;
}
