# Coverage readiness and secure handover

Implemented November 30, 2026. These additions use the existing four workspaces and do not add a paid service.

## Command: coverage and readiness

Open `/command/coverage`. Select a 5–30 minute response window and calculate. The server uses up to 20 actual assigned/non-cancelled requests from the last seven days, up to 10 available ambulances with active GPS no older than two minutes, and up to 10 registered staffed hospitals. Synthetic accounts/resources are excluded. Requests awaiting dispatch block relocation suggestions.

The free OSRM table endpoint supplies directed road-time estimates. The algorithm compares one crew move to each hospital post, retains every other crew at its current location, and suggests a move only if it strictly increases the number of recorded request locations within the response window. Relocations over 30 minutes or unreachable by road are excluded. Equal improvements favor shorter relocation. Coverage percentages describe this bounded historical sample, not geographic/population coverage or a demand forecast. Coverage during relocation is not modeled. No vehicle or assignment is changed.

Confirm hospital parking/staging permission and crew readiness before acting. Calculations are snapshots and should be repeated after operational changes. Missing data and unavailable routing produce explicit messages; there is no fabricated fallback. OSRM excludes live traffic and emergency driving behavior. Its public community endpoint has no availability guarantee; `ROUTING_URL` can point to a compatible self-hosted service.

Network readiness shows whether GPS is within two minutes and bed updates are within 15 minutes. These are review thresholds, not guarantees of actual capacity. A resource timestamp includes allocation/discharge changes; it is not an independent physical bed audit. Hospital capacity forms show the same age indicator.

## Crew and receiving hospital: QR handover

The assigned crew opens the patient handover during transport or after arrival, once the hospital has confirmed the reservation, and selects **Create new handover QR**. The QR contains only a random code; it has no patient information and cannot log anyone in. It expires after five minutes. Reissuing revokes earlier unused codes. Only SHA-256 hashes are stored in PostgreSQL.

The hospital opens `/hospital/care`, selects **Scan QR with camera**, then **Acknowledge handover**. Pasting the code is also supported. Camera scanning requires browser permission and a secure origin (localhost or HTTPS). Codes are held only in page memory and are not placed in URLs, local storage or the offline queue.

The server requires the signed-in receiving hospital and an arrived journey with a confirmed reservation. Successful receipt is recorded in the incident history/audit. Expired, replaced, used and wrong-hospital codes fail. Concurrent redemption consumes a code only once. A second acknowledged handover for the same journey is rejected, including after code reissue attempts. Acknowledgment does not admit the patient or change bed counts; normal hospital admission/discharge remain separate.

## Verification

- 45 JavaScript/TypeScript tests and 7 Python tests passed, including real PostgreSQL workflow tests.
- Coverage tests check improvement, preserving other crew coverage, unreachable posts, relocation limits, ties, role restrictions, input validation and the pending-dispatch gate.
- Handover integration tests check role/ownership, transport/arrival requirements, expiry, replacement, hash storage, wrong-hospital access, concurrent redemption, exactly one history entry, and unchanged arrival status before explicit admission.
- Live external verification retrieved an OSRM road-time matrix, road geometry, Nominatim search results and OpenStreetMap tiles.
- Hospital handover controls were checked in Chrome; submitting an unknown code returned the expected hospital-scoped rejection.
- Command screen calculation was checked in the browser against the running server. It truthfully reported no registered live resources and the existing request awaiting dispatch. Existing user requests were preserved.
- Production build, type checking, lint, formatting and database/schema comparison passed. Production dependency audit reported zero vulnerabilities.
- Physical camera scanning across devices has not been verified. Existing two-device video/network traversal limitations remain unchanged.

## Ambulance location fix and walkthrough

The vehicle registration endpoint now converts an explicitly saved former sample vehicle into a live registered vehicle. Previously it retained its sample flag, disappeared from the live network and left the sharing button disabled even after a successful save. No GPS coordinate is invented during registration.

Crew tracking now requests an immediate device location with desktop-compatible accuracy, keeps trying after transient timeouts/unavailability, requests a fresh fix every 45 seconds while parked, and stops on permission denial or an explicit stop. In-flight saves and stop messages are serialized so a late save cannot undo a stop. Late callbacks cannot update a stopped session. The UI distinguishes finding a location from a server-confirmed saved location. Navigation away from this page or closing it stops its tracking session; reopen the crew controls and share again when needed. This is foreground browser tracking, not background mobile tracking.

Actual Chrome verification on November 30: saved the user's existing entered vehicle registration, observed the sharing button become enabled, then acquired and saved a real device position with approximately ±90 m reported accuracy. A direct PostgreSQL check confirmed a non-synthetic registered vehicle and the saved location timestamp/accuracy without printing coordinates. The QR instructions are now visible on ambulance overview and assignment pages even before an active assignment exists. Code generation remains gated to a confirmed hospital journey.

Final checks: 49 JavaScript/TypeScript tests plus 7 Python tests passed (56 total), production build/type checks/lint passed. Added regression coverage for registering a former sample vehicle and tracking retries, denied permissions, stationary refresh and late callbacks.

Walkthrough sequence:

1. Command invites the crew and hospital's registered emails through Team access. Each teammate claims their invite in My account and signs in again.
2. Hospital registers its actual facility/capabilities on Overview, then sets its real operational bed total in Patient care or Care resources.
3. Crew saves its actual registration and availability, selects Share live crew location, grants browser/macOS location access if needed, and waits for Location saved with a current time and reported accuracy.
4. Citizen selects Request help, enters the situation and actual location, then sends. Command sees the request; existing user requests should be preserved.
5. Command reviews priority/required capability, calculates a dispatch plan and applies reviewed assignments, or uses Assign nearest team. Compatible capacity and fresh crew location are required; the hospital bed is reserved atomically.
6. Crew opens its assignment and selects Accept assignment, Start response and Arrived at scene. Hospital opens Incoming patients and confirms the same request. Crew and receiving hospital can join the consultation for that request; physical two-device media/network traversal is still unverified.
7. Crew selects Start hospital journey. In Patient handover, save relevant notes and select Create new handover QR. The actual QR appears here, expires in five minutes, and can be reissued. There is no QR for an unassigned patient.
8. Crew marks Arrived at hospital. Hospital opens Patient care, scans or pastes the crew code, and selects Acknowledge handover. Admission remains separate: Incoming patients → the arrived request → Admit patient & complete.
9. Hospital assigns its doctor/updates care and later uses Discharge & release bed. Verify history and availability update. Command can review Coverage & readiness after no requests await dispatch; it needs real recent demand, registered posts and idle crews with fresh GPS.
10. Offline & sync is opt-in on each trusted device. It supports cached response information and queued SOS/status updates. QR handover, dispatch and capacity changes require a live server. Disaster planning is explicitly hypothetical and never modifies live requests or beds. Citizen medical records remain marked Coming soon.

Use each role's own signed-in browser profile/session. All current links are local to this Mac; a phone cannot use its own localhost address to reach this installation. Reliable cross-network video still needs relay infrastructure.

## Response review and request search

Added a role-specific Needs attention panel on response overviews and request lists. It reviews dispatch waiting, crew acceptance and hospital confirmation after two minutes, plus assigned crew GPS that is missing, paused or older than two minutes. Reminders derive from the authorized loaded incident records, refresh their clock every 15 seconds, exclude terminal incidents and disappear when their condition clears. Additional handover/status notes do not reset the original assignment waiting clock. The panel indicates disconnected/stale information and links to the corresponding request without mutating it. These thresholds are operational reminders, not automated clinical assessments. No OS notifications or background escalation are claimed.

Request lists now combine a status selector (including active-only) with case-insensitive text search across ID, location, description, patient, crew call sign and hospital. Counts explicitly refer to loaded records (the API currently returns up to 100); searching is local to that authorized set. No-match states and Clear filters are supported. Opening a review reminder resets filters to make its request visible.

Verification: 55 JavaScript/TypeScript and 7 Python tests passed (62 total), including the existing database workflow suite. Six new tests cover threshold boundaries, role-specific reminders, history updates, condition resolution, terminal exclusions/priority ordering and combined search filters. Production build, type checking and lint passed. Browser verification against existing actual records confirmed the delayed-dispatch reminder, no-match search, cancelled-only filtering, and reminder selection restoring the full list. Existing incident data was not modified. No paid dependencies or services were added.
