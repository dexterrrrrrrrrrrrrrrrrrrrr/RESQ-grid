# Citizen location acquisition

The previous citizen GPS helper made one 15-second request and stopped on timeout. It now first requests a fresh normal-accuracy device fix for up to eight seconds, then listens for a precise device fix after a temporary error or missing callback. The complete attempt is bounded to 30 seconds. Permission denial ends the attempt immediately. Invalid/stale fixes are rejected. It never falls back to an IP-derived point or a fixed city.

The SOS screen and shared location picker display retry progress and allow cancellation/manual map selection. Cancelling, selecting manually or leaving the page stops the watch and ignores late device callbacks, so a delayed fix cannot replace the selected point. The map editor remains available during acquisition.

Eight unit tests cover a fresh fix, recovery after temporary failures, silent callbacks/deadline cleanup, denied permission before/during retry, cancellation/late fixes, stale coordinates and an already-cancelled request. These tests use stubbed device callbacks and do not prove physical sensor acquisition.

Observed browser results: the in-app browser progressed through retry and still returned no location, then showed the map fallback. Direct Google Chrome showed a real current device fix with approximately ±90 m accuracy. That Chrome result was observed during the user's interaction; no emergency was submitted by the verification. This does not guarantee that another browser/device or future request will provide a fix.

If the in-app browser times out, open `http://localhost:5173/sos` directly in Chrome or Safari on this Mac. Allow this site's location permission and check device Location Services. If a device still cannot locate itself, choose its actual map point or address search result. The page displays the returned accuracy so the user can check and correct it before sending.

Browser behavior depends on secure context, user permission and device location services. See [MDN geolocation monitoring](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/watchPosition).
