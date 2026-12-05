# Offline continuity checkpoint

Implemented opt-in account-isolated IndexedDB snapshots and durable SOS/status outbox, stable request/mutation references, expected-status conflict checks and atomic server replay receipts. Offline actions are clearly marked undelivered. A stale/conflicting update is retained for review instead of silently overwriting a newer response. Expired SOS operations are never automatically sent. Dispatch, hospital registration/capacity and consultation setup require connectivity.

Cached profiles are used only for offline UI access to previously opted-in local data, never as server authorization. Every sync validates the current server session and account before sending. Signout removes local data and asks before discarding queued work. Expired storage is removed on access. No credentials or session tokens are stored in IndexedDB/localStorage.

The production service worker caches versioned public app assets only. It excludes all API responses and external map tiles. Full offline reload requires the built product preview, not the Vite HMR development server. npm run build generates the worker; npm run preview:product starts the built frontend with the same API proxy. Existing open pages can queue during network failure in either mode.

Actual checks: five IndexedDB tests passed (deduplication, immutable operation references, opt-in, action allow-list, account isolation), alongside eight foundation and seven Python tests. Twelve PostgreSQL workflow tests passed, including duplicate receipt replay, conflicting key reuse and stale expected status rejection. Production build and lint were checked. Browser outage/reconnect verification is part of final integration checks; do not equate the unit adapter with a physical network outage test.
