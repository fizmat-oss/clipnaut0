import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const key = loadEnv(mode, process.cwd(), '').YT_API_KEY;
  if (key) process.env.YT_API_KEY = key; // process.env stringifies undefined, so only set a real value
  return {
    server: { port: 5173, strictPort: true }, // Google sign-in only accepts this address
    plugins: [
      react(),
      // shortcut: API runs inside the Vite dev server; split into its own Node server when you deploy
      // Loaded only by the dev server: importing it starts the posting clock, which a `vite build` must never run.
      { name: 'api', async configureServer(s) { const { apiMiddleware } = await import('./server/api.js'); s.middlewares.use(apiMiddleware); } },
    ],
  };
});
