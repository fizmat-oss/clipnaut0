import { useState } from 'react';
import { api } from '../api.js';
import { CopyButton, ErrorText, useAction } from '../ui.jsx';

const TOOLS = [['titles', 'Titles'], ['description', 'Description'], ['tags', 'Tags'], ['script', 'Script']];
const enc = encodeURIComponent;

export default function AiTools({ params }) {
  const [tool, setTool] = useState('titles');
  const [topic, setTopic] = useState(params.get('topic') || '');
  const [keywords, setKeywords] = useState('');
  const [notes, setNotes] = useState('');
  const [out, setOut] = useState({});
  const { loading, error, run } = useAction();

  const input = { videoTopicOrTitle: topic, keywords: keywords.split(',').map((k) => k.trim()).filter(Boolean), notes };
  const generate = () => run(async () => {
    const result = await api('/api/generate', { body: { kind: tool, input } });
    setOut((o) => ({ ...o, [tool]: result }));
  });
  const r = out[tool];

  return (
    <>
      <div className="tabs" role="tablist">
        {TOOLS.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tool === id} className={tool === id ? '' : 'secondary'} onClick={() => setTool(id)}>{label}</button>
        ))}
      </div>
      <div className="form">
        <label>Video topic or working title<input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. minecraft speedrun tips for beginners" /></label>
        <label>Keywords (comma separated, optional)<input value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="minecraft speedrun, any% guide" /></label>
        <label>Notes for the AI (optional)<textarea rows="2" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Audience, tone, what happens in the video…" /></label>
        <button disabled={loading || !topic.trim()} onClick={generate}>{loading ? 'Writing…' : `Write ${tool}`}</button>
      </div>
      <ErrorText error={error} />

      {r && tool === 'titles' && (
        <section className="panel">
          <ul className="list">{r.titles.map((t) => <li key={t}><span>{t}</span><CopyButton text={t} /></li>)}</ul>
          <p className="actions"><button className="secondary" onClick={() => run(async () => {
            const scores = await api('/api/title-score', { body: { titles: r.titles } });
            setOut((o) => ({ ...o, titles: { titles: scores.sort((a, b) => b.overall - a.overall).map((s) => s.title) } }));
          })}>Sort by title score</button></p>
        </section>
      )}
      {r && tool === 'description' && (
        <section className="panel">
          <pre className="output">{r.description}{'\n\n'}{r.hashtags.join(' ')}</pre>
          <p className="actions"><CopyButton text={`${r.description}\n\n${r.hashtags.join(' ')}`} />
            <a href={`#/upload?title=${enc(topic)}&description=${enc(`${r.description}\n\n${r.hashtags.join(' ')}`)}`}>Use in a new upload →</a></p>
        </section>
      )}
      {r && tool === 'tags' && (
        <section className="panel">
          <p className="chips">{r.tags.map((t) => <span key={t} className="chip">{t}</span>)}</p>
          <p className="actions"><CopyButton text={r.tags.join(', ')} />
            <a href={`#/upload?title=${enc(topic)}&tags=${enc(r.tags.join(', '))}`}>Use in a new upload →</a></p>
        </section>
      )}
      {r && tool === 'script' && (
        <section className="panel">
          <h2>Hook</h2><p>{r.hook}</p>
          <h2>Outline</h2><ol>{r.outline.map((s) => <li key={s}>{s}</li>)}</ol>
          <h2>Script</h2><pre className="output">{r.script}</pre>
          <CopyButton text={`${r.hook}\n\n${r.script}`} />
        </section>
      )}
    </>
  );
}
