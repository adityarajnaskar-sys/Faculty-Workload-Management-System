import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// server/index.js runs Vite in middleware mode, so the API and the pages share port 5104.
export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true },
});
