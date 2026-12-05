import { afterEach, describe, expect, it, vi } from 'vitest';
import { watchCrewLocation } from '../apps/web/src/lib/crew-location';
function device() {
  let fix: PositionCallback = () => {};
  let fail: PositionErrorCallback = () => {};
  const geo = {
    watchPosition: vi.fn(
      (ok: PositionCallback, error: PositionErrorCallback) => {
        fix = ok;
        fail = error;
        return 7;
      },
    ),
    clearWatch: vi.fn(),
    getCurrentPosition: vi.fn(),
  };
  return {
    geo: geo as unknown as Geolocation,
    mocks: geo,
    fix: (p: GeolocationPosition) => fix(p),
    fail: (code: number) =>
      fail({ code, message: 'device error' } as GeolocationPositionError),
  };
}
afterEach(() => vi.useRealTimers());
describe('Real-device crew location lifecycle', () => {
  it('requests a fresh desktop-compatible fix immediately and while parked', () => {
    vi.useFakeTimers();
    const d = device();
    const stop = watchCrewLocation(d.geo, vi.fn(), vi.fn());
    expect(d.mocks.getCurrentPosition).toHaveBeenCalledWith(
      expect.any(Function),
      expect.any(Function),
      { enableHighAccuracy: false, maximumAge: 0, timeout: 20000 },
    );
    vi.advanceTimersByTime(45000);
    expect(d.mocks.getCurrentPosition).toHaveBeenCalledTimes(2);
    stop();
    vi.advanceTimersByTime(90000);
    expect(d.mocks.getCurrentPosition).toHaveBeenCalledTimes(2);
    expect(d.mocks.clearWatch).toHaveBeenCalledWith(7);
  });
  it('keeps trying after timeout and accepts a later real device fix', () => {
    vi.useFakeTimers();
    const d = device(),
      save = vi.fn(),
      error = vi.fn();
    const stop = watchCrewLocation(d.geo, save, error);
    d.fail(3);
    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({ code: 3 }),
      false,
    );
    expect(d.mocks.clearWatch).not.toHaveBeenCalled();
    const p = {
      timestamp: Date.now(),
      coords: { latitude: 1, longitude: 2, accuracy: 20 },
    } as GeolocationPosition;
    d.fix(p);
    expect(save).toHaveBeenCalledWith(p);
    stop();
  });
  it('stops after denied permission and ignores late callbacks', () => {
    vi.useFakeTimers();
    const d = device(),
      save = vi.fn(),
      error = vi.fn();
    watchCrewLocation(d.geo, save, error);
    d.fail(1);
    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({ code: 1 }),
      true,
    );
    d.fix({} as GeolocationPosition);
    expect(save).not.toHaveBeenCalled();
    vi.advanceTimersByTime(90000);
    expect(d.mocks.getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(d.mocks.clearWatch).toHaveBeenCalledWith(7);
  });
});
