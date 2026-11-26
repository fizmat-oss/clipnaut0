import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Only the interface: server/main.js runs the API next to it (npm run dev), and `vite build` makes the phone version.
export default defineConfig({ plugins: [react()] });
