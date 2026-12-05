import { describe, expect, it, vi } from 'vitest';
import {
  createCrewTracker,
  type CrewTrackingState,
} from '../apps/web/src/lib/crew-tracker';
const flush = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
function setup() {
  let clock = 100000;
  let fix!: (position: GeolocationPosition) => void;
  let error!: (error: GeolocationPositionError, fatal: boolean) => void;
  const stopWatch = vi.fn();
  const watch = vi.fn((f: typeof fix, e: typeof error) => {
    fix = f;
    error = e;
    return stopWatch;
  });
  const send = vi.fn<(path: string, body: unknown) => Promise<unknown>>(
    async () => ({}),
  );
  const states: CrewTrackingState[] = [];
  const tracker = createCrewTracker({
    watch,
    send,
    onState: (s) => states.push(s),
    now: () => clock,
  });
  const position = (timestamp = clock) =>
    ({
      timestamp,
      coords: { latitude: 48, longitude: 2, accuracy: 20 },
    }) as GeolocationPosition;
  return {
    tracker,
    watch,
    send,
    states,
    stopWatch,
    fix: (p = position()) => fix(p),
    error: (fatal = false) =>
      error({ code: fatal ? 1 : 3 } as GeolocationPositionError, fatal),
    advance: () => {
      clock += 6000;
    },
    position,
  };
}
describe('crew tracking lifecycle', () => {
  it('requires explicit start and a server receipt, keeps one watch, and retries transient GPS errors', async () => {
    const s = setup();
    expect(s.watch).not.toHaveBeenCalled();
    let resolve!: () => void;
    s.send.mockImplementationOnce(
      () =>
        new Promise<void>((r) => {
          resolve = r;
        }),
    );
    s.tracker.start();
    s.tracker.start();
    expect(s.watch).toHaveBeenCalledTimes(1);
    s.error();
    expect(s.states.at(-1)?.sharing).toBe(true);
    s.fix();
    await flush();
    expect(s.states.at(-1)?.fix).toBeNull();
    resolve();
    await flush();
    expect(s.states.at(-1)?.fix?.accuracy).toBe(20);
    expect(s.states.at(-1)?.error).toBe('');
    await s.tracker.stop();
  });
  it('rejects old, invalid and repeated fixes instead of substituting a location', async () => {
    const s = setup();
    s.tracker.start();
    s.fix(s.position(1));
    await flush();
    expect(s.send).not.toHaveBeenCalled();
    s.fix({
      ...s.position(),
      coords: { ...s.position().coords, latitude: 200 },
    });
    await flush();
    expect(s.send).not.toHaveBeenCalled();
    const saved = s.position();
    s.fix(saved);
    await flush();
    s.advance();
    s.fix(saved);
    await flush();
    expect(s.send).toHaveBeenCalledTimes(1);
    await s.tracker.stop();
  });
  it('serializes stop after an in-flight fix and ignores late callbacks', async () => {
    const s = setup();
    let resolve!: () => void;
    s.send.mockImplementationOnce(
      () =>
        new Promise<void>((r) => {
          resolve = r;
        }),
    );
    s.tracker.start();
    s.fix();
    await flush();
    const stopping = s.tracker.stop();
    s.advance();
    s.fix();
    expect(s.stopWatch).toHaveBeenCalledTimes(1);
    expect(s.send).toHaveBeenCalledTimes(1);
    resolve();
    await stopping;
    await flush();
    expect(s.send.mock.calls.map((c) => c[0])).toEqual([
      '/telemetry',
      '/telemetry/stop',
    ]);
    expect(s.states.at(-1)?.sharing).toBe(false);
    expect(s.states.at(-1)?.fix).toBeNull();
  });
  it('stops capture when permission is revoked and reports an unconfirmed server stop', async () => {
    const s = setup();
    s.send.mockRejectedValueOnce(new Error('offline'));
    s.tracker.start();
    s.error(true);
    await flush();
    expect(s.stopWatch).toHaveBeenCalledTimes(1);
    expect(s.states.at(-1)?.sharing).toBe(false);
    expect(s.states.at(-1)?.error).toContain('server has not confirmed');
  });
  it('disposes on workspace exit, rejects later fixes and never updates unmounted consumers', async () => {
    const s = setup();
    s.tracker.start();
    const count = s.states.length;
    s.tracker.dispose();
    s.fix();
    s.tracker.start();
    await flush();
    expect(s.watch).toHaveBeenCalledTimes(1);
    expect(s.stopWatch).toHaveBeenCalledTimes(1);
    expect(s.send.mock.calls.map((c) => c[0])).toEqual(['/telemetry/stop']);
    expect(s.states).toHaveLength(count);
  });
});
