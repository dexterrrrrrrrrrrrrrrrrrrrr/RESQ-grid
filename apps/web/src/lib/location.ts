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
      : 'Location acquisition timed out. Move near a window, retry, or select your location on the map.';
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
export function getLocation(): Promise<LocationPoint> {
  return new Promise((resolve, reject) => {
    try {
      locationAvailable();
    } catch (error) {
      reject(error);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) =>
        resolve({
          name: 'Current location',
          latitude: p.coords.latitude,
          longitude: p.coords.longitude,
          accuracy: p.coords.accuracy,
          timestamp: new Date(p.timestamp).toISOString(),
        }),
      (error) => reject(new Error(locationError(error))),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 0 },
    );
  });
}
