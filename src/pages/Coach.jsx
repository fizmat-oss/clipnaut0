import { useEffect, useRef, useState } from 'react';
import { request } from '../api.js';
import { ArrowUp, Sparkles } from 'lucide-react';

const STARTERS = [
  'Give me 5 video ideas for a beginner gaming channel',
  'How do I write a hook that keeps viewers past 30 seconds?',
  'Review this title: "I tried every fast food burger"',
];

export default function Coach() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [messages]);

  async function send(text) {
    text = text.trim();
    if (!text || busy) return;
    const history = [...messages, { role: 'user', content: text }];
    setMessages([...history, { role: 'assistant', content: '' }]);
    setInput(''); setBusy(true); setError('');
    try {
      const res = await request('/api/coach', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: history }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Request failed (${res.status})`);
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = '', reply = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        const events = buf.split('\n\n');
        buf = events.pop();
        for (const e of events) {
          const msg = JSON.parse(e.replace(/^data: /, ''));
          if (msg.error) throw new Error(msg.error);
          if (msg.text) {
            reply += msg.text;
            setMessages([...history, { role: 'assistant', content: reply }]);
          }
        }
      }
    } catch (e) {
      setError(e.message);
      setMessages((m) => (m.at(-1)?.content ? m : m.slice(0, -1)));
    } finally {
      setBusy(false);
    }
  }

  const composer = (
    <form className="composer" onSubmit={(e) => { e.preventDefault(); send(input); }}>
      <label className="sr-only" htmlFor="coach-input">Message</label>
      <textarea id="coach-input" rows="2" value={input} onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input); } }}
        placeholder="Can you audit my channel?" />
      <div className="composer-bar">
        <span className="muted">Enter to send · Shift+Enter for a new line</span>
        <button className="round" disabled={busy || !input.trim()} aria-label="Send"><ArrowUp size={18} /></button>
      </div>
    </form>
  );

  if (!messages.length) {
    return (
      <div className="hero">
        <h2 className="hero-title">Where should we start?</h2>
        {composer}
        {error && <p className="error" role="alert">{error}</p>}
        <ul className="suggestions">
          {STARTERS.map((s) => <li key={s}><button className="link-row" onClick={() => send(s)}><Sparkles size={16} aria-hidden="true" />{s}</button></li>)}
        </ul>
      </div>
    );
  }

  return (
    <div className="chat">
      <div className="chat-log" aria-live="polite">
        {messages.map((m, i) => (
          <div key={i} className={`bubble ${m.role}`}>{m.content || '…'}</div>
        ))}
        <div ref={end} />
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {composer}
      {!busy && <button className="link" onClick={() => setMessages([])}>New chat</button>}
    </div>
  );
}
