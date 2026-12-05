import { describe, it, expect } from 'vitest';
import { listenConfig } from '../apps/api/src/listen-config';
// @ts-expect-error The deployment generator is a small native ESM script.
import { vercelConfig } from '../scripts/vercel-config.mjs';
describe('hosted deployment boundaries', () => {
  it('keeps local startup private and uses Render PORT only when supplied', () => {
    expect(listenConfig({})).toEqual({ host: '127.0.0.1', port: 4000 });
    expect(listenConfig({ API_PORT: '4001' }).port).toBe(4001);
    expect(
      listenConfig({
        PORT: '10000',
        API_PORT: '4001',
        API_BIND_HOST: '0.0.0.0',
      }),
    ).toEqual({ host: '0.0.0.0', port: 10000 });
    expect(() => listenConfig({ PORT: 'bad' })).toThrow();
    expect(() => listenConfig({ API_BIND_HOST: 'example.com' })).toThrow();
  });
  it('preserves auth routes, strips the API proxy prefix and keeps APIs out of SPA fallback', () => {
    const config = vercelConfig('https://resq-test.onrender.com');
    expect(config.rewrites[0]).toEqual({
      source: '/api/auth/:path*',
      destination: 'https://resq-test.onrender.com/api/auth/:path*',
    });
    expect(config.rewrites[1]).toEqual({
      source: '/api/:path*',
      destination: 'https://resq-test.onrender.com/:path*',
    });
    expect(config.rewrites[2].source).toContain('(?!api');
    expect(config.headers[0].headers[0].value).toContain('no-store');
  });
  it('does not allow credentials, local HTTP, paths or lookalike hosts into the proxy', () => {
    for (const origin of [
      'http://localhost:4000',
      'https://resq.onrender.com.evil.test',
      'https://secret:password@resq.onrender.com',
      'https://resq.onrender.com/path',
      'https://resq.onrender.com?key=secret',
    ])
      expect(() => vercelConfig(origin)).toThrow();
  });
});
