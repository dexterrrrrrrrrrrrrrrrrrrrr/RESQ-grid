// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { api, NetworkError, HttpError } from '../apps/web/src/lib/api';
afterEach(() => vi.unstubAllGlobals());
it('reports uncertain delivery after a lost response rather than claiming nothing was saved', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockRejectedValue(new TypeError('connection reset')),
  );
  await expect(
    api('/incidents', { method: 'POST', body: '{}' }),
  ).rejects.toThrow('Delivery is unconfirmed');
});
it('treats a timed-out combined signal as a network failure so offline recovery can run', async () => {
  const signal = AbortSignal.abort(
    new DOMException('timed out', 'TimeoutError'),
  );
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(signal.reason));
  await expect(api('/incidents', { signal })).rejects.toBeInstanceOf(
    NetworkError,
  );
});
it('preserves deliberate cancellation without announcing a network failure', async () => {
  const signal = AbortSignal.abort();
  const listener = vi.fn();
  window.addEventListener('resq-network', listener);
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(signal.reason));
  try {
    await expect(api('/incidents', { signal })).rejects.toBe(signal.reason);
    expect(listener).not.toHaveBeenCalled();
  } finally {
    window.removeEventListener('resq-network', listener);
  }
});
it('does not announce a server outage as connected', async () => {
  const listener = vi.fn();
  window.addEventListener('resq-network', listener);
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        new Response('{"message":"Unavailable"}', { status: 503 }),
      ),
  );
  try {
    await expect(api('/incidents')).rejects.toBeInstanceOf(HttpError);
    expect(listener.mock.calls[0][0].detail).toBe(false);
  } finally {
    window.removeEventListener('resq-network', listener);
  }
});
