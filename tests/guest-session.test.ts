// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { citizenSession } from '../apps/web/src/lib/guest';

afterEach(() => vi.unstubAllGlobals());

it('allows a slow session connection and shares duplicate taps without sending an SOS', async () => {
  let reject!: (reason: unknown) => void;
  const fetch = vi.fn().mockImplementation(
    () =>
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
  );
  vi.stubGlobal('fetch', fetch);
  const timeout = vi.spyOn(AbortSignal, 'timeout');
  try {
    const first = citizenSession();
    const second = citizenSession();
    expect(second).toBe(first);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe('/api/auth/sign-in/anonymous');
    expect(timeout).toHaveBeenCalledWith(60000);
    const check = expect(first).rejects.toThrow('does not send an SOS');
    reject(new TypeError('Connection reset'));
    await check;
    // A failed connection must release the shared request so a retry can run.
    fetch.mockRejectedValueOnce(new TypeError('Still offline'));
    await expect(citizenSession()).rejects.toThrow(
      'Could not connect your SOS session',
    );
    expect(fetch).toHaveBeenCalledTimes(2);
  } finally {
    timeout.mockRestore();
  }
});
