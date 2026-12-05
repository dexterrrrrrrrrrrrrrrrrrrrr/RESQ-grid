import { readFileSync } from 'node:fs';
import { privateLanIp } from '../../scripts/lan-config.mjs';
import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
const allowedHosts = process.env.WEB_ORIGIN
  ? [new URL(process.env.WEB_ORIGIN).hostname]
  : [];
const host = process.env.RESQ_LAN_IP
  ? privateLanIp(process.env.RESQ_LAN_IP)
  : '127.0.0.1';
const https = process.env.RESQ_LAN_IP
  ? {
      cert: readFileSync(
        fileURLToPath(
          new URL('../../.local/phone-tls/server.pem', import.meta.url),
        ),
      ),
      key: readFileSync(
        fileURLToPath(
          new URL('../../.local/phone-tls/server.key', import.meta.url),
        ),
      ),
    }
  : undefined;
export default defineConfig({
  preview: { allowedHosts, host, https },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  plugins: [react(), tailwindcss()],
  server: {
    host,
    https,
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
