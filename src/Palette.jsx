import { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { api } from './api.js';

// Ctrl+K: jump to any page, post, clip, or start a video from a topic.
export default function Palette({ pages }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const [items, setItems] = useState([]);
  const box = useRef(null);
  useEffect(() => {
    const key = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o); }
      if (e.key === 'Escape') setOpen(false);
    };
    const show = () => setOpen(true);
    addEventListener('keydown', key); addEventListener('palette', show);
    return () => { removeEventListener('keydown', key); removeEventListener('palette', show); };
  }, []);
  useEffect(() => {
    if (!open) return;
    setQ(''); setI(0);
    box.current?.showModal();
    api('/api/posts').then((d) => setItems((o) => [...o.filter((x) => x.kind !== 'Post'), ...d.posts.map((p) => ({ kind: 'Post', label: p.title || p.name, to: '#/autopost' }))]), () => {});
    api('/api/shorts').then((l) => setItems((o) => [...o.filter((x) => x.kind !== 'Clip'), ...l.flatMap((j) => j.clips.filter((c) => c.version).map((c) => ({ kind: 'Clip', label: c.title, to: j.made ? '#/studio' : '#/shorts' })))]), () => {});
  }, [open]);
  if (!open) return null;
  const t = q.trim().toLowerCase(), all = [...pages.map(([id, label]) => ({ kind: 'Page', label, to: `#/${id}` })), ...items];
  const found = (t ? all.filter((x) => x.label.toLowerCase().includes(t)) : all.filter((x) => x.kind === 'Page')).slice(0, 12);
  if (t) found.push({ kind: 'Make', label: `AI video about "${q.trim()}"`, to: `#/studio?topic=${encodeURIComponent(q.trim())}` });
  const go = (x) => { setOpen(false); if (x) location.hash = x.to; };
  return (
    <dialog ref={box} className="palette" aria-label="Search" onClose={() => setOpen(false)} onClick={(e) => e.target === box.current && setOpen(false)}>
      <label className="palette-box"><Search size={18} aria-hidden="true" /><span className="sr-only">Search</span>
        <input autoFocus value={q} placeholder="Search pages, posts, clips, or type a video topic" onChange={(e) => { setQ(e.target.value); setI(0); }} onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setI((n) => Math.min(found.length - 1, n + 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setI((n) => Math.max(0, n - 1)); }
          if (e.key === 'Enter') { e.preventDefault(); go(found[i]); }
        }} /></label>
      <ul role="listbox" aria-label="Results">{found.map((x, n) => <li key={x.kind + x.label + n} role="option" aria-selected={n === i} onPointerMove={() => setI(n)} onClick={() => go(x)}><span>{x.label}</span><span className="muted">{x.kind}</span></li>)}</ul>
    </dialog>
  );
}
