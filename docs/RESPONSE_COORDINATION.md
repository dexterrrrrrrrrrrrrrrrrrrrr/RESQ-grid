# Response coordination, vitals trends and hospital readiness

## Where to find the features

- Command overview and response pages: **Response escalations**.
- Assigned response details: **Patient vitals → Measured vitals over time**.
- Hospital overview, incoming responses and Patient care: **Hospital readiness**.
- Assigned crew and command staff see a read-only readiness checklist in response details.

## Escalations and reviewed replacement

The server evaluates dispatch, crew-acceptance and hospital-confirmation delays
using a two-minute operational threshold. Missing, paused, future-dated or stale
crew GPS also produces a reminder while a crew is responding before hospital arrival.

The command feed refreshes on incident notifications, focus, reconnection and a
15-second timer. It is an in-app review feed, not an SMS, push notification or
unattended background paging service. The feed covers the first 200 active
responses ordered by priority and age and explicitly warns when this limit is reached.

Acknowledgements persist with the command operator's identity and timestamp.
They apply to the specific alert occurrence and do not hide an unresolved delay.
A replacement assignment or changed location fix creates a new occurrence rather
than inheriting an acknowledgement for a different situation.

Command staff can review replacement candidates for an assignment that remains
unaccepted after two minutes. Replacement requires explicit review confirmation,
a matching current assignment, fresh GPS, an available registered crew and the
existing 50 km straight-line service radius. The server rechecks eligibility in a
serializable transaction. Concurrent replacement or acceptance rejects stale
changes. An open recent consultation must be ended first. Accepted or ongoing
responses cannot be reassigned through this shortcut.

Replacement releases the prior vehicle, assigns the new one, starts a new
acceptance clock and preserves the receiving hospital reservation. It does not
cancel the patient request or reserve another bed. History records both vehicle
labels. Notifications are scoped to current participants; network refreshes also
let the old crew discover the changed assignment.

## Vitals trends

Each of the four charts uses actual stored, manually entered readings, ordered
by measurement time, across up to 50 latest reading sets. A missing vital creates
a gap rather than a zero or a connecting line. Single points and zero measurements
are preserved. Each chart has its own vertical scale, timestamps and an expandable
text list. There is no interpolation, predicted vital, clinical score or diagnosis.

The existing vitals API remains the source of chart data. New records arrive via
its authorized refresh flow. Browser and database fixtures used for verification
are disposable and do not represent measurements from a real patient.

## Hospital readiness

Only the receiving hospital can save the bed-prepared flag, active receiving
clinician from its own directory, equipment-checked flag and arrival instructions.
A response reports ready only when the hospital has confirmed the incoming
patient and all three checklist items are satisfied. This is a staff report,
not an independent verification of physical equipment, bed or clinician availability.

Each save has a version. An older editor receives a conflict instead of overwriting
another update. The editor retains a draft when fresh saved data differs and
provides a **Load latest checklist** action. Closed responses are read-only.

The checklist never changes capacity, admission or discharge counts. Its clinician
selection records receiving readiness and is separate from the existing inpatient
care assignment. Inactive/deleted directory clinicians prevent a ready result.

## Persistence and verification

Migration `20261205160000_response_coordination` adds `HospitalReadiness` and
`EscalationAcknowledgement`. Prisma client generation and migration deployment
are required when installing these changes on another checkout.

Local verification on 5 December 2026:

- 24 focused tests passed across coordination and existing vitals tests.
- Coordination tests passed again after adding the open-consultation safeguard.
- Type checking, targeted ESLint, changed-file formatting and production build passed.
- Browser: four charts rendered; a hospital checklist saved and survived reload;
  command acknowledgement survived reload; explicit review gated replacement;
  replacement removed the old acceptance alert and appeared in the hospital
  workspace while the confirmed hospital and checklist remained unchanged.
- Permissions, stale versions, duplicate acknowledgement, missing values,
  concurrent replacement and unchanged bed reservations were checked with isolated fixtures.

This does not establish physical-device or cross-network verification. HAPI FHIR
configuration remains separate and was not enabled by this change. An existing
sign-out stall was observed in the in-app browser during account switching; separate
localhost/127.0.0.1 sessions were used for the two roles, and all verification
accounts and sessions were removed afterward.
