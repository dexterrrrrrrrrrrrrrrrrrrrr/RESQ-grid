# RESQ Grid local verification and rating

Verified on 3 December 2026, approximately 21:20–21:26 IST, on the private Mac installation. Product revision: `e822524` on `codex/resq-grid-product`.

**Updated assessment after the 21:37–21:44 IST follow-up: 9/10 as a locally demonstrated hackathon prototype.** The initial 21:26 assessment was 8.5/10 because the in-app browser location attempt and native video attempt did not pass. A later native Chrome repeat established real Mac location acquisition, persisted crew GPS, trusted-contact delivery and bidirectional real-media transport with shared end. The earlier failed attempts remain recorded below. This is a subjective assessment, not an official jury result, measured reliability percentage or certification of emergency-service readiness.

## Build and regression checks

| Check                                                  | Actual result                                                      |
| ------------------------------------------------------ | ------------------------------------------------------------------ |
| Production build                                       | Passed; existing main JavaScript chunk size advisory remains       |
| TypeScript checks                                      | Passed across workspaces                                           |
| Lint and formatting                                    | Passed                                                             |
| JavaScript and TypeScript tests                        | 161 passed across 24 files, with real database integration enabled |
| Python intelligence tests                              | 7 passed                                                           |
| Total automated tests                                  | **168 passed**                                                     |
| Frontend, proxy, API, PostgreSQL readiness and FastAPI | Passed against running services                                    |
| PostgreSQL durability smoke check                      | Write, disconnect/reconnect, read and cleanup passed               |

PostgreSQL client-query and Starlette/httpx deprecation warnings remain. Passing fixtures cover their stated assertions; they do not establish every browser/device path.

## Four role emergency journey

`npm run verify:app` passed through the running website proxy, API and database with isolated temporary citizen, command, crew and hospital records:

- Account-free guest SOS persisted; duplicate submission returned the same request.
- Command received a live incident notification and could see the request.
- Dispatch selected the isolated available ambulance and receiving hospital using fresh supplied telemetry.
- Assigned crew and hospital could see their request; unrelated crew access was denied before assignment.
- Citizen/crew messages persisted and duplicate retries did not duplicate messages.
- Crew status transitions and hospital confirmation succeeded.
- Secure handover code creation and hospital receipt succeeded. This checks the QR payload workflow, not physical camera scanning of a printed QR.
- Admission and discharge completed; the bed returned to available with zero reserved/occupied, and the ambulance was released.
- Guest tracking and application manifest/icons passed.

This is a live API journey using separate authenticated role sessions, not a complete four-human browser rehearsal. Verification resources were isolated from the operational network and removed afterward.

## Maps GPS and trusted contacts

`npm run verify:sync` passed: crew registration and supplied GPS telemetry persisted and immediately triggered an authenticated command update through the running website proxy.

`npm run verify:maps` passed against real free public services: Nominatim returned places, OpenStreetMap returned a tile, and OSRM returned a 229-point route of approximately 6,202 metres and a 2×2 road-time matrix. These are provider connectivity checks, not live traffic or guaranteed service availability.

The current database regression suite passed trusted-link coordinate permissions, changing ambulance coordinates, stale-fix suppression, crew sharing disabled, released assignments, status-only isolation, expiry and revocation. A prior same-day browser check at this revision displayed real OpenStreetMap tiles and both synthetic SOS/ambulance markers; that visual check was not repeated in this session.

**Fresh device acquisition did not pass:** the normal in-app browser remained in location acquisition and then reported that the browser did not return a location. Manual coordinates immediately selected a point and enabled Send SOS; no request was sent in that browser check. Supplied coordinates and passing telemetry propagation are not evidence of actual GPS movement. The citizen map point is the submitted SOS point, not continuous citizen-phone tracking.

Existing tracking links remain status-only. A new link must include the location-sharing option to reveal coordinates. A localhost link works only on the Mac; no remote/public deployment was enabled.

## Hindi Kannada and AI checks

`npm run verify:trusted-sos` passed with actual local TranslateGemma inference:

| Input case                    | Observed English output                                                 |
| ----------------------------- | ----------------------------------------------------------------------- |
| Hindi location                | I need help. I'm near the bus stop.                                     |
| Kannada location              | I need help. I am near the bus station.                                 |
| Hindi negation and quantity   | I am not having any difficulty breathing. Two people have been injured. |
| Kannada negation and quantity | I am not having any breathing problems. Two people have been injured.   |

Original Kannada and reviewed English text persisted separately. Signed-out restricted tracking reflected status changes, and the revoked token was refused. Four synthetic sentences are a smoke check, not a language benchmark. Spoken Hindi/Kannada recognition, accents, background noise and arbitrary translation accuracy remain unverified.

`npm run verify:reports` passed actual local Nemotron extraction, source quotations, printed-reference-range comparisons, consent rejection, unsaved analysis with zero stored records, authenticated save/list/reopen/delete, and denial to other accounts and staff. Synthetic lab text was used. This does not verify medical accuracy across arbitrary clinical documents or OCR quality on real scans.

The report script initially hit HTTP 429 because several verification scripts created accounts within the five-signups-per-minute protection. It passed after the normal cooldown. Rate limits were not disabled.

`npm run verify:voice` passed actual `nemotron-3-nano:4b` drafting in 2.26 seconds from a supplied cyclist-incident transcript. It preserved the incident and landmark and created zero SOS requests automatically. This checks text-to-draft inference, not microphone transcription.

## Video consultation

Current real database/socket tests passed assigned-role authorization, rejection of strangers and duplicate participants, offer forwarding, shared end notification, persisted ended status and refusal to rejoin an ended call. Recovery/playback tests also passed. Their media objects and SDP are fixtures, not actual camera calls.

**Fresh real-media check blocked:** native Chrome signed in with a temporary crew account and rendered its assigned synthetic request. Navigation changed the URL, but the visible workspace did not reliably update; a reload produced a blank content area, and the join control could not be operated. No new successful camera/microphone acquisition or bidirectional media result was established. The isolated window was closed and the temporary account/request/resource fixture was removed. The cause of this browser/rendering failure was not isolated during this verification.

Earlier Mac-only media results are documented separately in `VIDEO_CONSULTATION_CHECK.md` and `OFFLINE_ACCESS_VERIFICATION.md`; they are historical evidence, not a fresh pass today. Separate devices, mobile networks and restrictive-network TURN remain unverified. No public relay was provisioned.

## Basis of the initial 8.5 rating

The strongest evidence is the persistent end-to-end response workflow, role protection, capacity invariants, real local AI, privacy-controlled tracking and repeatable local checks. The remaining deductions concern practical usability and field confidence: the fresh GPS acquisition failure, unreliable native consultation rendering, absent cross-device/cross-network validation and limited language/clinical evaluation. Adding features or counting tests alone would not resolve those gaps.

At the initial review, priorities included browser consultation join/end and fresh device location reaching the response workflow and a trusted contact. The successful Mac follow-up below adds evidence for those paths. A complete four-human rehearsal, Kannada/Hindi speech checks and a separate-network media test remain outstanding.

## Native Mac follow up verification

Fresh checks at approximately 21:37–21:44 IST on 3 December 2026 used normal native Chrome controls. No terminal browser automation, mocked device position, prerecorded media, public exposure or paid service was used. Application code remained unchanged. The prior browser/rendering issue did not recur during this successful attempt; its root cause has not been established, so the successful repeat does not prove that intermittent failures are eliminated.

### Actual device location

- An isolated Incognito SOS page requested location. Chrome offered one-time permission, which was accepted for this test.
- The page reported a real device-derived fix with approximately ±35 metres accuracy and enabled Send SOS. No SOS was sent from this location-acquisition check.
- A temporary ambulance account then explicitly enabled crew sharing. The interface showed a server-confirmed device fix and continued sharing while navigating to Video consultation. Later timestamps showed additional real fixes.
- PostgreSQL contained the fresh location, accuracy and sharing state. A temporary location-enabled trusted link returned exactly the stored real crew coordinates. Coordinates are intentionally omitted from this committed report.
- The signed-out contact page displayed the ambulance GPS timestamp and ±35 metre accuracy and loaded its OpenStreetMap region. Its SOS point remained a separately labelled supplied fixture coordinate; it was not represented as device GPS.
- Clicking Stop sharing location changed the interface to sharing off. PostgreSQL recorded `sharing=false`; the same contact endpoint returned `ambulanceLocation=null`. Revocation then returned 404.

This confirms actual Mac acquisition and propagation. It does not verify physical phone movement, locked-screen continuity or the in-app browser geolocation provider.

### Actual camera and microphone transport

- The crew signed in using Incognito; the receiving hospital used a separate Guest profile. Both opened the same assigned synthetic request through their Video consultation navigation.
- Chrome's permission UI identified the actual FaceTime HD Camera and built-in MacBook Air microphone. One-time permissions were used.
- Both pages reached Connected and independently reported incoming audio and video data over their five-second RTP counter samples. These were real hardware media sessions, not test SDP or mocked streams.
- Hospital Mute/Unmute and Pause/Enable camera controls changed state, and the call continued.
- Crew End consultation changed both sides to Consultation ended. Browser camera/microphone recording indicators cleared. PostgreSQL stored the consultation as ENDED with an end timestamp.

RTP reception establishes media transport. It does not independently certify audible clarity, decoded-picture quality or clinical suitability; no human partner confirmed those properties. No recording was saved. Separate-device/mobile-network and restrictive-network TURN behavior remain unverified.

### Final assessment

**9/10 for the locally demonstrated hackathon prototype**, reflecting the earlier 168 passing tests, full live local response journey, real map/AI checks and the now successful actual Mac GPS/media verification. This is an engineering judgment about a hackathon prototype, not a promise that a jury will give the same score. The remaining point reflects unresolved field/deployment confidence, broader language and clinical evaluation, and the unexplained earlier browser failure. A production or emergency-service readiness claim would require substantially different evidence.

All temporary accounts, assignment, vehicle, hospital and tracking records from the successful follow-up were removed after capture/sharing stopped. The Mac remains private on localhost. Existing user records and browser sessions were preserved.
