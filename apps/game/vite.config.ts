import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('../../packages/style/src', import.meta.url)) },
  },
  server: { host: '127.0.0.1', port: 5173 },
  build: { target: 'es2022' },
});
