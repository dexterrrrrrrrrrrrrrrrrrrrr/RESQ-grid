// Request real device fixes only. A temporary timeout must not end a sharing session.
export function watchCrewLocation(
  geo: Geolocation,
  onFix: (position: GeolocationPosition) => void,
  onError: (error: GeolocationPositionError, fatal: boolean) => void,
) {
  let active = true;
  let watch: number | null = null;
  let poll: ReturnType<typeof setInterval> | undefined;
  const stop = () => {
    active = false;
    if (watch !== null) geo.clearWatch(watch);
    if (poll) clearInterval(poll);
    watch = null;
  };
  const success = (p: GeolocationPosition) => {
    if (active) onFix(p);
  };
  const failure = (e: GeolocationPositionError) => {
    if (!active) return;
    const fatal = e.code === 1;
    if (fatal) stop();
    onError(e, fatal);
  };
  // Desktop browsers may have a network-derived location but no high-accuracy GPS.
  const options = { enableHighAccuracy: false, maximumAge: 0, timeout: 20000 };
  watch = geo.watchPosition(success, failure, options);
  if (active) {
    geo.getCurrentPosition(success, failure, options);
    if (active)
      poll = setInterval(
        () => geo.getCurrentPosition(success, failure, options),
        45000,
      );
  }
  return stop;
}
