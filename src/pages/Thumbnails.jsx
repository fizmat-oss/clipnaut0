import { useState } from 'react';
import { api, request } from '../api.js';
import { ErrorText, useAction } from '../ui.jsx';

export default function Thumbnails({ params }) {
  const [title, setTitle] = useState(params.get('title') || '');
  const [prompt, setPrompt] = useState('');
  const [images, setImages] = useState([]); // newest first: { seed, prompt, url }
  const ai = useAction();
  const img = useAction();

  const writePrompt = () => ai.run(async () => setPrompt((await api('/api/generate', { body: { kind: 'thumbnailPrompt', input: { videoTitle: title } } })).prompt));

  // fetch (not <img src>) so the free-limit message can be shown.
  const generate = () => img.run(async () => {
    const seed = Math.floor(Math.random() * 1e6), p = prompt.trim();
    const res = await request(`/api/image?prompt=${encodeURIComponent(p)}&seed=${seed}&w=1280&h=720`);
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Image failed (${res.status})`);
    const url = URL.createObjectURL(await res.blob());
    setImages((list) => [{ seed, prompt: p, url }, ...list]);
  });

  return (
    <>
      <p className="muted">Images come from NVIDIA FLUX when an NVIDIA key is saved in Settings (a few seconds each), otherwise from the free Pollinations service (one image every 45 seconds).</p>
      <div className="form">
        <label>Video title (optional, lets the AI write the image prompt)
          <div className="row">
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="I Survived 100 Days in Hardcore Minecraft" />
            <button type="button" className="secondary" disabled={ai.loading || !title.trim()} onClick={writePrompt}>{ai.loading ? 'Writing…' : 'Write prompt with AI'}</button>
          </div>
        </label>
        <ErrorText error={ai.error} />
        <label>Image prompt
          <textarea rows="3" value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Shocked gamer face next to a giant glowing diamond, dark cave, dramatic lighting" />
        </label>
        <button disabled={img.loading || !prompt.trim()} onClick={generate}>{img.loading ? 'Generating…' : images.length ? 'Generate another' : 'Generate thumbnail'}</button>
      </div>
      <ErrorText error={img.error} />
      {images.length > 0 && (
        <div className="thumbs">
          {images.map((i) => (
            <figure key={i.seed}>
              <img src={i.url} alt={`Generated thumbnail for: ${i.prompt}`} width="640" height="360" />
              <figcaption className="actions">
                <a href={i.url} download={`thumbnail-${i.seed}.jpg`}>Download</a>
                <a href={`#/upload?thumb=${encodeURIComponent(i.prompt)}&seed=${i.seed}&title=${encodeURIComponent(title)}`}>Use when posting →</a>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </>
  );
}
