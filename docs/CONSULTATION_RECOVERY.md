# Consultation recovery and capture cleanup

Implemented 1 December 2026. This hardens the existing crew–hospital consultation; it does not add a hosted service, recording or a TURN deployment.

## Behavior

After local media is acquired and a peer is created, an initial signaling connection must be confirmed within 20 seconds. Interrupted signaling or connecting/disconnected media gets a recovery window of up to 30 seconds. If the relevant deadline expires, capture tracks stop, the peer and socket close, and the interface explains that the user can rejoin. These are browser timers; suspension/background scheduling can delay them. Waiting for a partner after an authorized join is a visible state, not an unbounded hidden connection attempt.

A successful authorized signaling rejoin clears its own deadline. A connected media state clears the separate media deadline. Repeated interruption events do not keep extending a pending deadline. Cleanup on leave/cancel/unmount clears all deadlines so old attempts cannot stop a later call. The existing immediate failure handling and shared-call-end behavior remain in place.

When a video request fails with `NotFoundError`, `NotReadableError` or `OverconstrainedError`, the app tries microphone-only acquisition and explicitly displays that no video is being sent. If audio acquisition also fails, the error remains visible. Permission denial does not trigger an automatic second request. Users can still select microphone-only mode before joining. Media granted after a user cancels is immediately stopped without creating a call.

The browser check also uncovered a regression in the preceding response-recovery change: refreshing the same session profile on focus could restart the response hook and unmount an active call panel. The hook now depends on account/role identity, retaining the latest profile in a ref for optional offline persistence. A regression test verifies that same-account refresh does not reset loading, clear requests or disconnect its live socket. Changing accounts/roles still causes cleanup.

## Verification

- Final automated suite: 140 JavaScript/TypeScript tests plus 7 Python tests, **147 total**.
- Nine added consultation regressions cover a never-connected socket, prolonged signaling interruption, successful authorized rejoin, brief/prolonged media interruption, each of three camera-failure fallback cases, denied permission and late media after cancellation. The existing blocked-autoplay/manual-playback regression still passes.
- The same-session hook regression passes alongside existing event-burst, outage, validated-snapshot and account-isolation checks.
- `npm run verify:app` passed against the real website proxy/API/PostgreSQL: guest SOS and duplicate retry, command notification, actual nearest eligible dispatch against isolated supplied telemetry, crew/hospital visibility, scoped persistent messaging, hospital confirmation, secure QR handover, admission, discharge, bed restoration and crew release. This script uses explicitly supplied synthetic coordinates; it is not physical GPS evidence.
- Build, type checking, lint, formatting and local service readiness passed.

## Browser evidence and current blocker

A fresh native Chrome Guest session used disposable crew/hospital accounts and a synthetic assigned request. Opening the actual camera permission flow exposed the same-session unmount regression above. It was corrected and verified with a regression test. The repeat real-camera check could not finish: native Chrome accessibility automation repeatedly returned `timeoutReached`, even while browser inventory and app health remained available. This change therefore has **no newly completed two-browser real-media result**. The Guest test window was closed, no recording was made, and only its disposable accounts/request/resources were removed.

The earlier successful two-profile Mac camera/microphone transport and shared-end checks remain documented in [video consultation verification](VIDEO_CONSULTATION_CHECK.md). They predate these changes and are not presented as a fresh rerun. Physical iPhone use, mobile-network transitions, sound/picture quality judged by a person and restrictive-network TURN behavior remain unverified.

Implementation references: [MDN getUserMedia error meanings](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) and [MDN peer connection states](https://developer.mozilla.org/en-US/docs/Web/API/RTCPeerConnection/connectionState). Free browser media APIs cannot themselves guarantee connectivity across every network.

## Later Mac check and playback controls

A later reconnect allowed crew (Guest) and hospital (Incognito) to acquire the real Mac camera and microphone. The hospital reached Connected and reported incoming audio and video data. Microphone mute/unmute and camera pause/re-enable labels changed correctly. Ending from hospital displayed Consultation ended, cleared its capture indicator, and persisted ENDED plus an end timestamp. Browser controls failed again before a reliable fresh crew reception/end observation. This is partial fresh media evidence, not a completed bidirectional rerun. Disposable records were removed.

The response partner video no longer displays the browser's generic playback bar (pause, volume, seeking and fullscreen menu). The explicit Play response audio and video action remains available after autoplay rejection. Microphone/camera/leave/end controls remain separate. The existing autoplay regression now also checks that native controls are absent; all ten consultation playback/recovery checks passed after this UI change, along with build and lint.
