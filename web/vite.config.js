import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

// Giao diện web build ra web/dist; máy chủ tools/web/app-server.mjs phục vụ thư mục này ở http://localhost:4720.
// Chạy dev: npm run dev:web (proxy /api sang máy chủ đang chạy).
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: '/',
  plugins: [vue(), tailwindcss()],
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 900 },
  server: { port: 5174, proxy: { '/api': { target: 'http://localhost:4720', headers: { host: 'localhost:4720', origin: 'http://localhost:4720' } } } },
});
