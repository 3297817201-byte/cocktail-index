import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const viteBasePath =
  (globalThis as { process?: { env?: Record<string, string | undefined> } })
    .process?.env?.VITE_BASE_PATH || '/';

export default defineConfig({
  base: viteBasePath,
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: false,
  },
  build: {
    target: 'es2020',
    sourcemap: false,
  },
});
