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
