# Nearest-team assignment check

Checked on 1 December 2026 against the private local installation.

## Actual cause

The real ambulance was marked available but location sharing was off and its saved GPS fix was stale. All hospital resources in the database belonged to sample facilities, which live dispatch excludes. These conditions leave no eligible crew/hospital pair. Existing requests were preserved.

During browser verification the website/API processes were also found stopped; a cached app shell showed a reconnect screen. Only those missing processes were restarted on loopback. The existing PostgreSQL and intelligence processes/data were preserved. Health and readiness checks passed afterward.

## Change

The command-center request details now show **Assignment readiness** next to **Assign nearest team**:

- Eligible crew and compatible available-bed counts.
- Specific actions for missing registration, unavailable crews, paused/stale GPS, the 50 km service radius, incompatible hospital capability and missing beds.
- A checked timestamp, 15-second refresh and **Recheck availability**.

The authenticated command-only readiness endpoint and transactional assignment use the same selection function. Assignment rechecks actual availability before atomically reserving the ambulance and bed. Failure messages state the blocking conditions. Readiness is read-only and never reserves capacity. Existing location freshness, role, specialty, sample exclusion, distance and concurrency protections remain enforced.

## Actual verification

- 98 JavaScript/TypeScript tests and 7 Python tests passed (105 total).
- Regression exercises unauthorized readiness access; paused/stale GPS; out-of-range crew; sample hospitals; unavailable beds; incompatible specialty; unchanged capacity during readiness checks; a successful assignment to the eligible fixture team; and refusal to check an already assigned request.
- Running-website verification passed guest SOS → command notification → nearest assignment → crew/hospital visibility → secure QR handover → admission/discharge and bed/vehicle restoration. Supplied fixture coordinates were used; this does not claim physical GPS movement. Temporary fixtures were cleaned up.
- Browser check of actual command data displayed both current blockers and updated its timestamp after **Recheck availability**. No existing request was assigned or modified during that check.
- Build, typecheck, lint, formatting and service readiness passed. Existing large-bundle and dependency deprecation advisories remain.

## What the actual team must supply

1. Ambulance crew: register the real vehicle, set **Available**, select **Share live crew location**, grant location permission and keep the portal open. Dispatch needs a fix no older than two minutes.
2. Hospital team: register its real facility/location/capabilities from its overview, then enter actual operational bed capacity in **Patient care**. A compatible free general bed within 50 km is required.
3. Command center: select the request, **Recheck availability**, then **Assign nearest team**. Availability is revalidated on assignment, so a concurrent response can still consume a resource.

No sample facility was converted, capacity invented, stale location refreshed artificially or public endpoint opened.
