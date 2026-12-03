# Offline access boundaries and verification

Verified 1 December 2026 on the private Mac installation.

## Changes

Saved response snapshots now carry the authenticated role as well as the account ID. A snapshot from another role, including a legacy snapshot without role metadata, is rejected. After a live session observes a role change, its previous offline profile, response snapshot and queued operations are cleared; the user must explicitly opt in again. This cannot detect a remote role change while a device remains completely offline: the existing 24-hour expiry remains the bound on previously authorized offline access.

Profile and snapshot writes are atomic with an in-transaction opt-in check. Pending-operation writes also recheck opt-in inside their transaction. Disabling storage cannot be undone by an overlapping snapshot or queue write. Other accounts' records remain isolated. These protections do not add offline dispatch, bed changes or cached medical reports.

## Actual checks

- 144 JavaScript/TypeScript tests and 7 Python tests passed, including real local database integration tests: **151 total**.
- Added regressions cover role mismatch, role-change invalidation, another account's isolation, an opted-out snapshot write and an overlapping opt-out/pending-request write.
- Build, type checking and lint passed. The build still reports a JavaScript chunk size warning; it is not a failed build.
- Live synchronization verification passed through the running website proxy, API and PostgreSQL: crew registration and supplied GPS telemetry persisted and caused an authenticated Command Center update. This verifies data propagation, not a physical device position.
- Live free map services passed: Nominatim search, OpenStreetMap tiles, OSRM road geometry (229 points, 6,202 metres) and a 2x2 road-time matrix. Public services retain their availability and usage limits.
- Normal in-app browser controls verified the account-free SOS page, opening the map editor, selecting coordinates and the Send SOS button becoming enabled. No request was sent by that UI check.

## Remaining verification

Native Chrome controls intermittently timed out. A later reconnect permitted a fresh real-media check with crew in Guest and hospital in Incognito. Both acquired the actual Mac camera/microphone; the hospital reached Connected and reported incoming audio and video data. Its microphone/camera buttons toggled correctly. Hospital End consultation reached Consultation ended, its capture indicator cleared, and PostgreSQL recorded ENDED with an end timestamp. Controls failed again before a reliable fresh crew-side reception/shared-end observation; the repeat is therefore partial, not a newly proven bidirectional result. Earlier bidirectional Mac results are documented in VIDEO_CONSULTATION_CHECK.md. No terminal browser alternative was used. Only the disposable test accounts/request/resources were removed. Physical iPhone GPS, cross-network media and restrictive-network TURN remain unverified. No public exposure or paid service was configured.

A numerical hackathon score is a subjective review, not a certification of emergency-service or clinical readiness. These results do not justify claiming that every real-device path has passed.
