export interface CrewTrackingState {
  sharing: boolean;
  fix: { timestamp: string; accuracy: number } | null;
  error: string;
}
export function createCrewTracker({
  watch,
  send,
  onState,
  now = Date.now,
}: {
  watch: (
    fix: (position: GeolocationPosition) => void,
    error: (error: GeolocationPositionError, fatal: boolean) => void,
  ) => () => void;
  send: (path: string, body: unknown) => Promise<unknown>;
  onState: (state: CrewTrackingState) => void;
  now?: () => number;
}) {
  let state: CrewTrackingState = { sharing: false, fix: null, error: '' };
  let generation = 0,
    disposed = false;
  let stopWatch: (() => void) | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  let lastSaved = 0,
    lastAttempt = -Infinity,
    pending = false;
  const update = (patch: Partial<CrewTrackingState>) => {
    state = { ...state, ...patch };
    if (!disposed) onState(state);
  };
  const enqueue = (work: () => Promise<unknown>) => {
    const result = queue.then(work);
    queue = result.catch(() => {});
    return result;
  };
  function stop() {
    const attempt = ++generation;
    const wasSharing = state.sharing;
    stopWatch?.();
    stopWatch = null;
    update({ sharing: false });
    if (!wasSharing) return queue.then(() => {});
    return enqueue(() => send('/telemetry/stop', {})).then(
      () => {},
      (error) => {
        if (generation === attempt)
          update({
            error: `Location capture stopped, but the server has not confirmed it: ${(error as Error).message}`,
          });
        throw error;
      },
    );
  }
  function start() {
    if (disposed || state.sharing) return;
    const attempt = ++generation;
    lastAttempt = -Infinity;
    update({ sharing: true, error: '', fix: null });
    try {
      const stopNewWatch = watch(
        (position) => {
          if (
            disposed ||
            generation !== attempt ||
            pending ||
            now() - lastAttempt < 5000 ||
            position.timestamp <= lastSaved
          )
            return;
          const { latitude, longitude, accuracy } = position.coords;
          if (
            !Number.isFinite(position.timestamp) ||
            position.timestamp < now() - 60000 ||
            position.timestamp > now() + 10000 ||
            !Number.isFinite(latitude) ||
            Math.abs(latitude) > 90 ||
            !Number.isFinite(longitude) ||
            Math.abs(longitude) > 180 ||
            !Number.isFinite(accuracy) ||
            accuracy < 0
          ) {
            update({
              error:
                'Waiting for a valid, fresh device location. No location has been substituted.',
            });
            return;
          }
          pending = true;
          lastAttempt = now();
          void enqueue(() =>
            generation === attempt && !disposed
              ? send('/telemetry', {
                  latitude,
                  longitude,
                  accuracy,
                  timestamp: new Date(position.timestamp).toISOString(),
                })
              : Promise.resolve(),
          )
            .then(() => {
              if (generation !== attempt || disposed) return;
              lastSaved = position.timestamp;
              update({
                fix: {
                  timestamp: new Date(position.timestamp).toISOString(),
                  accuracy,
                },
                error: '',
              });
            })
            .catch((error) => {
              if (generation === attempt && !disposed)
                update({ error: (error as Error).message });
            })
            .finally(() => {
              pending = false;
            });
        },
        (error, fatal) => {
          if (generation !== attempt || disposed) return;
          update({
            error: fatal
              ? 'Location permission was denied. Allow location in your browser and device settings before retrying.'
              : 'Waiting for your device location. Retrying automatically; keep this workspace open.',
          });
          if (fatal) void stop().catch(() => {});
        },
      );
      if (generation !== attempt || disposed) stopNewWatch();
      else stopWatch = stopNewWatch;
    } catch (error) {
      update({ sharing: false, error: (error as Error).message });
    }
  }
  return {
    start,
    stop,
    dispose: () => {
      disposed = true;
      const stopping = stop();
      void stopping.catch(() => {});
    },
  };
}
