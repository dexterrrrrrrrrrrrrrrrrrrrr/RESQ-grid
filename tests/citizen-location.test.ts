import { afterEach, describe, expect, it, vi } from 'vitest';
import { getLocation } from '../apps/web/src/lib/location';
function device() {
  let initial: PositionCallback = () => {},
    initialError: PositionErrorCallback = () => {};
  let update: PositionCallback = () => {},
    updateError: PositionErrorCallback = () => {};
  const geo = {
    getCurrentPosition: vi.fn(
      (ok: PositionCallback, fail: PositionErrorCallback) => {
        initial = ok;
        initialError = fail;
      },
    ),
    watchPosition: vi.fn(
      (ok: PositionCallback, fail: PositionErrorCallback) => {
        update = ok;
        updateError = fail;
        return 17;
      },
    ),
    clearWatch: vi.fn(),
  };
  vi.stubGlobal('window', { isSecureContext: true });
  vi.stubGlobal('navigator', { geolocation: geo });
  const fix = {
    coords: { latitude: 12.9716, longitude: 77.5946, accuracy: 25 },
    timestamp: Date.now(),
  } as GeolocationPosition;
  return {
    geo,
    fix,
    initial: (p = fix) => initial(p),
    update: (p = fix) => update(p),
    fail: (code: number) => initialError({ code } as GeolocationPositionError),
    watchFail: (code: number) =>
      updateError({ code } as GeolocationPositionError),
  };
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
describe('Citizen location acquisition', () => {
  it('accepts a fresh device fix without making a watch', async () => {
    const d = device();
    const result = getLocation();
    d.initial();
    expect(await result).toMatchObject({
      latitude: 12.9716,
      longitude: 77.5946,
      accuracy: 25,
    });
    expect(d.geo.watchPosition).not.toHaveBeenCalled();
  });
  it('recovers from an initial timeout and subsequent transient errors', async () => {
    const d = device(),
      retry = vi.fn();
    const result = getLocation({ onRetry: retry });
    d.fail(3);
    d.watchFail(2);
    d.watchFail(3);
    d.update();
    expect(await result).toMatchObject({ latitude: 12.9716 });
    expect(retry).toHaveBeenCalledTimes(1);
    expect(d.geo.watchPosition).toHaveBeenCalledTimes(1);
    expect(d.geo.clearWatch).toHaveBeenCalledWith(17);
  });
  it('retries even if the browser never invokes the initial callback, then times out cleanly', async () => {
    vi.useFakeTimers();
    const d = device();
    const result = getLocation();
    const check = expect(result).rejects.toThrow(
      'Open this page directly in Chrome or Safari',
    );
    await vi.advanceTimersByTimeAsync(8000);
    expect(d.geo.watchPosition).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(22000);
    await check;
    expect(d.geo.clearWatch).toHaveBeenCalledWith(17);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('does not retry denied permission', async () => {
    const d = device();
    const result = getLocation();
    const check = expect(result).rejects.toThrow('permission was denied');
    d.fail(1);
    await check;
    expect(d.geo.watchPosition).not.toHaveBeenCalled();
  });
  it('stops a watch when permission is denied during retry', async () => {
    const d = device();
    const result = getLocation();
    const check = expect(result).rejects.toThrow('permission was denied');
    d.fail(3);
    d.watchFail(1);
    await check;
    expect(d.geo.clearWatch).toHaveBeenCalledWith(17);
  });
  it('cancels acquisition so late fixes cannot overwrite a manual location', async () => {
    const d = device(),
      controller = new AbortController();
    const result = getLocation({ signal: controller.signal });
    const check = expect(result).rejects.toMatchObject({ name: 'AbortError' });
    d.fail(3);
    controller.abort();
    d.initial();
    d.update();
    await check;
    expect(d.geo.clearWatch).toHaveBeenCalledWith(17);
  });
  it('rejects stale or invalid positions instead of using invented coordinates', async () => {
    const d = device();
    const result = getLocation();
    d.initial({ ...d.fix, timestamp: Date.now() - 120000 });
    expect(d.geo.watchPosition).toHaveBeenCalledTimes(1);
    d.update();
    expect(await result).toMatchObject({ accuracy: 25 });
  });
  it('does not start geolocation when already cancelled', async () => {
    const d = device(),
      controller = new AbortController();
    controller.abort();
    await expect(
      getLocation({ signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(d.geo.getCurrentPosition).not.toHaveBeenCalled();
  });
});
