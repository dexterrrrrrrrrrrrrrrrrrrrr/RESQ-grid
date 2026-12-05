// @vitest-environment jsdom
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { it, expect, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import { SharedTracking } from '../apps/web/src/components/TrustedTracking';
it.each(['expiry', 'revocation'])(
  'removes previously displayed tracking after %s, including during an outage',
  async (reason) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.useFakeTimers();
    window.location.hash = 'x'.repeat(43);
    const data = {
      status: 'REQUESTED',
      updatedAt: new Date().toISOString(),
      checkedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 20000).toISOString(),
      hospital: null,
      timeline: [],
    };
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify(data), { status: 200 }),
      );
    if (reason === 'expiry') fetcher.mockRejectedValue(new Error('offline'));
    else fetcher.mockResolvedValue(new Response('{}', { status: 404 }));
    vi.stubGlobal('fetch', fetcher);
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(
          h(
            MemoryRouter,
            { initialEntries: ['/track#' + 'x'.repeat(43)] },
            h(SharedTracking),
          ),
        ),
      );
      expect(host.querySelector('h2')).not.toBeNull();
      expect(fetcher.mock.calls[0][0]).toBe('/api/tracking/view');
      expect(fetcher.mock.calls[0][1].credentials).toBe('omit');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(15000);
      });
      if (reason === 'expiry') {
        expect(host.querySelector('h2')).not.toBeNull();
        expect(host.textContent).toContain('last received update');
        await act(async () => {
          await vi.advanceTimersByTimeAsync(15000);
        });
        expect(host.textContent).toContain('expired');
      } else expect(host.textContent).toContain('revoked');
      expect(host.querySelector('h2')).toBeNull();
    } finally {
      await act(async () => root.unmount());
      host.remove();
      window.location.hash = '';
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  },
);
