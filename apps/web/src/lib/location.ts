export type LocationPoint = {
  name: string;
  latitude: number;
  longitude: number;
  accuracy?: number;
  timestamp?: string;
};
export function locationError(error: GeolocationPositionError) {
  return error.code === 1
    ? 'Location permission was denied. Allow location for this site in your browser and macOS Location Services, then try again. You can also select a point on the map.'
    : error.code === 2
      ? 'Your device could not determine its location. Check Location Services or choose a point on the map.'
      : 'Your browser did not return a location. Open this page directly in Chrome or Safari, allow location for this site and check your device’s Location Services. You can select your exact location on the map now.';
}
export function locationAvailable() {
  if (!window.isSecureContext)
    throw new Error(
      'Location requires HTTPS or localhost. Open this app directly in a secure browser tab.',
    );
  if (!navigator.geolocation)
    throw new Error(
      'This browser does not support location. Choose a point on the map.',
    );
}
export function getLocation(
  options: {
    signal?: AbortSignal;
    onRetry?: () => void;
  } = {},
): Promise<LocationPoint> {
  return new Promise((resolve, reject) => {
    try {
      locationAvailable();
    } catch (error) {
      reject(error);
      return;
    }
    const geo = navigator.geolocation;
    let settled = false;
    let retrying = false;
    let watch: number | undefined;
    const cleanup = () => {
      if (watch !== undefined) geo.clearWatch(watch);
      clearTimeout(firstTimer);
      clearTimeout(deadline);
      options.signal?.removeEventListener('abort', abort);
    };
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };
    const abort = () =>
      fail(new DOMException('Location request cancelled.', 'AbortError'));
    const success = (position: GeolocationPosition) => {
      if (settled) return;
      const { latitude, longitude, accuracy } = position.coords;
      if (
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        Math.abs(latitude) > 90 ||
        Math.abs(longitude) > 180 ||
        !Number.isFinite(accuracy) ||
        accuracy < 0 ||
        !Number.isFinite(position.timestamp) ||
        position.timestamp < Date.now() - 60000 ||
        position.timestamp > Date.now() + 10000
      ) {
        retry();
        return;
      }
      settled = true;
      cleanup();
      resolve({
        name: 'Current location',
        latitude,
        longitude,
        accuracy,
        timestamp: new Date(position.timestamp).toISOString(),
      });
    };
    const failure = (error: GeolocationPositionError) => {
      if (settled) return;
      if (error.code === 1) fail(new Error(locationError(error)));
      else retry();
    };
    const retry = () => {
      if (settled || retrying) return;
      retrying = true;
      clearTimeout(firstTimer);
      options.onRetry?.();
      // Keep listening after a transient timeout; stop on the first real fix.
      try {
        watch = geo.watchPosition(success, failure, {
          enableHighAccuracy: true,
          timeout: 20000,
          maximumAge: 0,
        });
        if (settled) geo.clearWatch(watch);
      } catch {
        fail(
          new Error(
            'Location could not start. Open this page directly in Chrome or Safari, or choose a map point.',
          ),
        );
      }
    };
    // Bound the whole attempt, even if a browser never invokes its callback.
    const firstTimer = setTimeout(retry, 8000);
    const deadline = setTimeout(
      () =>
        fail(new Error(locationError({ code: 3 } as GeolocationPositionError))),
      30000,
    );
    if (options.signal?.aborted) {
      abort();
      return;
    }
    options.signal?.addEventListener('abort', abort, { once: true });
    try {
      geo.getCurrentPosition(success, failure, {
        enableHighAccuracy: false,
        timeout: 8000,
        maximumAge: 0,
      });
    } catch {
      fail(
        new Error(
          'Location could not start. Open this page directly in Chrome or Safari, or choose a map point.',
        ),
      );
    }
  });
}
