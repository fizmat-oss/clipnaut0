import { useEffect, useState } from 'react';
import { Bookmark } from 'lucide-react';
import { api } from './api.js';
import { ErrorText, useAction } from './ui.jsx';

// Saved looks: press one to use it, or keep the current one under a name. value: { style, opts, made? }.
export default function Looks({ value, use }) {
  const [list, setList] = useState([]);
  const act = useAction();
  useEffect(() => { api('/api/presets').then(setList, () => {}); }, []);
  const save = () => {
    const name = prompt('Name of this look (an existing name is replaced):');
    if (name?.trim()) act.run(async () => setList(await api('/api/presets', { body: { name, ...value } })));
  };
  return (
    <div className="looks">
      <span className="muted">Looks</span>
      {list.map((p) => (
        <span key={p.id} className="look"><button type="button" className="chip-btn" onClick={() => use(p)}>{p.name}</button><button type="button" className="look-x" aria-label={`Delete look ${p.name}`} onClick={() => confirm(`Delete the look "${p.name}"?`) && act.run(async () => setList(await api(`/api/presets?id=${p.id}`, { method: 'DELETE' })))}>×</button></span>
      ))}
      <button type="button" className="secondary small" disabled={act.loading} onClick={save}><Bookmark size={14} aria-hidden="true" /> Save this look</button>
      <ErrorText error={act.error} />
    </div>
  );
}
