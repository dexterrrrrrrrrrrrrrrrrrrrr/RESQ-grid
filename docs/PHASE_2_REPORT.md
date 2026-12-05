# Emergency workflow verification

Verified locally on macOS on 30 November 2026 with real PostgreSQL 17. Product naming follows the user's instruction: RESQ Grid is the final product. Development checkpoint names stay in engineering documentation, not the website.

## Implemented

Exactly four authenticated role workspaces: Citizen/Patient, Ambulance/Paramedic, Hospital and Command Center. Public signup creates only citizens. Professional roles are provisioned outside the public interface.

Persisted SOS requests with shared Zod validation, coordinates, idempotent submission reference, patient ownership, status history and audit events. Command dispatch allocates the nearest available crewed ambulance and general hospital bed within 50 km. Serializable transactions, conditional updates, a partial unique active-assignment index and nonnegative balanced bed-capacity constraints prevent conflicting allocation.

Crew acceptance and ordered response steps; receiving-hospital confirmation before transport; admission on arrival. Admission releases the ambulance and converts a reserved bed to occupied. Citizens can cancel unassigned requests. Real responses and capacity replace placeholder metrics. Sample network seeding is repeatable and preserves journeys and resource counts.

Authenticated Socket.IO updates recheck the current database session and authorization before delivery. Notifications contain only the incident ID; clients fetch their scoped records. The browser proxy supports both polling and WebSocket upgrades.

## Actual results

- Production build, workspace TypeScript checks, ESLint/Ruff and formatting checks passed.
- Eight foundation tests and two FastAPI tests passed.
- Eleven real-database authentication and authorization tests passed.
- Eight real-database workflow tests passed: role/ownership boundaries, input/origin validation, duplicate prevention, complete journey and nine history/audit events, parallel allocation of the same incident, competing incidents for one ambulance, no-capacity rollback, and authenticated scoped realtime updates including logout revocation. Same-origin polling without Origin is covered as well.
- Live frontend, API proxy, liveness, PostgreSQL readiness and intelligence health passed. PostgreSQL insert/reconnect/read/cleanup passed.
- Whole-service restart passed: created and assigned a synthetic SOS through the live website proxy, stopped the managed services including PostgreSQL, restarted them without resetting data, retrieved the persisted assignment, and completed the four-role journey through authenticated HTTP APIs. Removed only that test request and returned its bed.
- Browser verification with a disposable account: login, help dialog, request submission, saved request restored after page reload, cancellation, and logout. A second browser-created request received assignment and all crew/hospital updates automatically without page reload, ending in patient admission with all nine timeline entries. The professional steps were exercised through authenticated APIs; their browser action flows were not separately exercised.
- Browser testing found a polling handshake issue: same-origin browser GETs omit Origin. Fixed the allow-list check to accept a trusted Referer when Origin is absent; unrelated origins/referrers remain rejected. Confirmed the browser shows Live updates and receives the full journey.
- npm audit reported zero vulnerabilities.
- Temporary workflow users, requests and assignments were removed. The browser fixture's occupied bed was returned. User accounts and unrelated records were preserved. Sample role passwords remain in ignored local files, never in source control.

## Limitations and blockers

The application runs locally; production hosting, organization onboarding, email verification/recovery and real emergency-service integration are not configured. Sample resources are explicitly identified in the UI. Dispatch uses straight-line distance, not road routing, clinical matching or live vehicle telemetry. Hospital discharge and bed release are pending. Incident lists currently return the newest 100 records.

Health records, medical report processing, advanced intelligence, maps and video calls remain unimplemented. FastAPI intentionally implements health only. There is no Judge Evidence Console. No Docker or paid service is required.

The referenced updated PDF was unavailable, so implementation uses the recovered conversation requirements. Official hackathon rules were not independently obtained; the user explicitly authorized final-product development. No claim is made that the entire unseen blueprint is finished.

Upstream non-failing deprecation warnings remain: Starlette's httpx TestClient adapter and pg's queued-query behavior through the Prisma adapter. No application test failures remain. The test environment needs permission to open local connections; the restricted initial foundation test attempt failed with EPERM and passed when rerun with that permission.
