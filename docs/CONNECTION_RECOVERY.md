# Response connection recovery

Implemented and verified on 1 December 2026. This change strengthens synchronization and delivery wording rather than adding an external service. No paid provider, new credential or network exposure is required.

## Corrected behavior

Previously, each incoming event aborted the current incident/resource refresh. A stream of events could therefore keep a slow read from completing. Refreshes now share one running job and coalesce additional events into a follow-up read. Each HTTP read has a ten-second deadline. Unmount/account changes abort the old job and detach its listeners. Snapshots are scoped to both account and current role in memory.

Both incident and resource responses are parsed before either is displayed. Failed/malformed refreshes retain the previous validated snapshot with an explicit stale-information warning. During connectivity/server failures, an available opted-in offline snapshot can be loaded; it cannot replace newer in-memory information with an older copy. A local storage error is shown separately and does not turn a successful live fetch into a failed sync.

Polling remains every 15 seconds, with immediate refresh on online, focus and visible-page return. Socket connectivity alone no longer makes the response view appear live after a failed data refresh. The response connection card in the main workspaces and immediate SOS tracking shows checking/success/failure, the last successful sync time and a retry button. Sync time is distinguished from the individual crew GPS and bed-report timestamps.

The API client now labels lost responses as **delivery unconfirmed**, rather than claiming no change reached the server. This matters when a write commits but its response is lost. Existing SOS/message/status idempotency protects the supported retry workflows. Deliberate cancellation remains distinct from a timeout. Server 5xx responses no longer announce successful connectivity to the connection indicator.

## Evidence

- 130 JavaScript/TypeScript tests and 7 Python tests passed: **137 total**.
- Ten focused regressions exercise event bursts during an in-flight read, a single follow-up, atomic snapshot validation, independent offline-storage failure, preserving newer information during an outage, recovery on online/focus, cross-account hiding, cleanup cancellation, uncertain delivery, timeout classification, deliberate cancellation and server-error connectivity state.
- Build, type checks, lint and formatting checks passed. Existing integration tests still cover dispatch/capacity invariants, scoped messaging, acknowledgements and offline replay.
- Native Chrome used a disposable citizen account with a synthetic request. Chrome DevTools **Go offline** was applied to that Guest tab. The app displayed connection loss and the old sync timestamp; the request stayed visible. **Go online** triggered a successful automatic refresh with a newer timestamp, without clicking retry or reloading. The saved message acknowledgement remained intact and message history recovered through its existing polling. The Guest window was closed after restoring connectivity. The sender API and database checks confirmed the same single acknowledgement; disposable records were removed.
- Local frontend/proxy/API/database/intelligence health checks passed afterward. The main app stayed private on loopback throughout; real accounts and requests were not edited for the test.

## Limits

This verifies a simulated per-tab outage on this Mac, not a physical iPhone journey, mobile-network transition or restrictive-network video relay. Existing video/phone limits still apply. The connection card reports retrieval success, not guaranteed clinical availability or emergency delivery. Background tabs and browser suspension can delay timers; returning to the page starts another refresh. Messages, report analysis and hospital-care editing have their own controls and errors; this change does not promise native background GPS or offline video.

## Same-session refresh correction

A later real browser permission check exposed that refreshing the session object on focus could restart the response hook and temporarily set its loading state, unmounting an active consultation panel. The hook now keys its lifetime to account/role identity and reads the latest profile through a ref for optional offline persistence. A same-account session refresh no longer restarts the response workspace. A focused regression verifies that the snapshot and mounted state remain available and the socket is not disconnected. Account or role changes still trigger cleanup and scoped loading.
