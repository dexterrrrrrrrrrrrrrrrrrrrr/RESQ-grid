import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
const allowedHosts = process.env.WEB_ORIGIN
  ? [new URL(process.env.WEB_ORIGIN).hostname]
  : [];
export default defineConfig({
  preview: { allowedHosts },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  plugins: [react(), tailwindcss()],
  server: {
    allowedHosts,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4000',
        ws: true,
        rewrite: (path) =>
          path.startsWith('/api/auth/') ? path : path.replace(/^\/api/, ''),
      },
    },
  },
});
