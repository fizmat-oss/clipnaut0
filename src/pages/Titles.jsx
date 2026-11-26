import { useState } from 'react';
import { api, tone } from '../api.js';
import { ErrorText, useAction } from '../ui.jsx';

const AXES = [['overall', 'Overall'], ['emotion', 'Emotion'], ['clarity', 'Clarity'], ['reading_age', 'Readability'], ['length', 'Length']];

export default function Titles() {
  const [text, setText] = useState('');
  const [scores, setScores] = useState([]);
  const { loading, error, run } = useAction();

  const score = (lines) => run(async () => setScores(await api('/api/title-score', { body: { titles: lines } })));
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);

  return (
    <>
      <p className="muted">Paste one or more titles, one per line. Scoring is instant and free.</p>
      <label className="sr-only" htmlFor="titles">Titles</label>
      <textarea id="titles" rows="5" value={text} onChange={(e) => setText(e.target.value)} placeholder={'I Tried Every Minecraft Speedrun Trick\n7 Speedrun Secrets Pros Never Tell You'} />
      <p className="actions">
        <button disabled={loading || !lines.length} onClick={() => score(lines)}>Score titles</button>
        {lines[0] && <a href={`#/ai-tools?topic=${encodeURIComponent(lines[0])}`}>Get AI title ideas →</a>}
      </p>
      <ErrorText error={error} />
      {scores.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Title</th>{AXES.map(([, l]) => <th key={l}>{l}</th>)}<th>Chars</th></tr></thead>
            <tbody>
              {[...scores].sort((a, b) => b.overall - a.overall).map((s) => (
                <tr key={s.title}>
                  <td>{s.title}</td>
                  {AXES.map(([k]) => <td key={k}><span className={`pill ${tone(s[k])}`}>{s[k]}</span></td>)}
                  <td>{s.chars}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
