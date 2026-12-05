# RESQ Grid 2.0

RESQ Grid connects citizens, ambulance crews, hospital teams and a command center through a persistent emergency response journey. This repository implements accounts, real SOS requests, protected live updates, GPS telemetry, OpenStreetMap search and routing, reviewed joint dispatch optimization, disaster planning, consultations, opt-in offline continuity, and hospital care through discharge.

## Start on macOS

Requires Node 22 LTS (22.12+), npm 10+, Python 3.11+. The verified environment uses Python 3.12 on Apple silicon. No Docker or system PostgreSQL installation is required.

```sh
npm ci
npm run setup
npm run dev
```

Open [RESQ Grid](http://localhost:5173). Setup generates private random credentials in ignored `.env`; never commit that file. Existing configuration and data are preserved. The supervisor starts a real project-local PostgreSQL 17 database, applies migrations, and starts the frontend, API and intelligence service. Ctrl+C stops its managed services. Data persists in `.local/postgres`; do not delete this directory to fix a startup issue.

For offline reload support, use the built product:

```sh
npm run build
npm run preview:product
```

Stop the previous supervisor before starting another. Open Offline & sync and wait for “App is ready to reopen offline” before testing an outage. Offline storage is opt-in, private to the signed-in account, and expires after 24 hours. Cached information is marked stale. Unsent SOS/status updates remain visibly undelivered until an authenticated replay succeeds; conflicts require review. API responses and map tiles are never cached by the service worker. Avoid storing patient information on shared devices.

| Component    | Address                      | Purpose                                   |
| ------------ | ---------------------------- | ----------------------------------------- |
| Website      | http://localhost:5173        | Four protected workspaces                 |
| API health   | http://127.0.0.1:4000/health | Liveness                                  |
| Readiness    | http://127.0.0.1:4000/ready  | Actual PostgreSQL + intelligence checks   |
| Intelligence | http://127.0.0.1:8000/health | FastAPI; authenticated internal optimizer |
| PostgreSQL   | 127.0.0.1:5432               | Persistent local database                 |

All listeners bind to loopback. Phones cannot reach this localhost installation directly. A multi-device installation needs a reachable HTTPS address and corresponding trusted-origin configuration; that deployment is not configured here.

## Connect the real team

Public signup creates a citizen account. The existing operator account supplied by the owner has Command Center access in the local database; no personal email or automatic admin grant is hardcoded in source.

1. Command Center → Team access: create a 24-hour, single-use invitation for a teammate's registered email and ambulance/hospital role. Share the private code yourself. No email is sent automatically.
2. Teammate → My account: accept the code, then sign in again. Role changes revoke existing sessions. Invitations store only a token hash and cannot grant Command Center access.
3. Ambulance overview: register the actual vehicle, select availability, explicitly share live location. Fresh device fixes are required for dispatch.
4. Hospital overview: register the actual facility, address, map point and capabilities. New facilities start at zero beds. Patient care → enter the actual operational total and staff directory.

Live queries exclude legacy sample resources and sample-account incidents. No sample accounts or network are seeded automatically. Historical user-created requests remain intact. Legacy seed scripts exist only for isolated verification and are not the real onboarding flow.

## Connected workflows

Citizen SOS uses device GPS, an explicitly selected search result, a map point or keyboard coordinates. No fixed city is substituted when GPS fails. Location timestamps and accuracy are visible. Crew telemetry is owner-authenticated, rejects old/duplicate fixes, and becomes ineligible for dispatch after two minutes without an update.

Command reviews OR-Tools CP-SAT recommendations before applying them. Allocation considers urgency, specialty compatibility, ambulance uniqueness, a 50 km straight-line service radius and actual reported bed capacity. It compares a greedy baseline without inventing a speedup. NetworkX reports eligibility connectivity. A one-use recommendation expires after a minute and rejects changed snapshots. Assignment and reservations commit atomically. Road geometry and non-traffic travel estimates come separately from OSRM.

Disaster planning creates clearly hypothetical demand against the current response network, with seeded reproducibility and facility closures. Saved runs are scoped to the command account. Planning never changes live dispatch or capacity.

Assigned crew and receiving hospital can open a WebRTC consultation. Signaling checks current authorization for both participants; media is peer-to-peer, not recorded. Camera/microphone controls, bitrate adaptation and audio fallback are implemented. STUN is provided without a key. Restrictive networks may require a reachable coturn relay. `TURN_PUBLIC_IP=<your reachable IPv4> npm run turn:config` generates private coturn configuration; it does not install or start a public relay. No relay is configured in the verified local environment. Physical media across devices/networks remains unverified.

Hospital confirmation precedes transport. Admission releases the ambulance and moves a reserved bed to occupied. Hospital staff can save clinical handovers, assign their own doctors and discharge an admitted patient. Discharge releases the occupied bed exactly once. Capacity edits reject stale versions and totals below reserved + occupied. The directory is staff-entered, not an external medical registry. Dispatch urgency and capabilities are operational inputs, not automated diagnosis.

## Immediate SOS and the app

Open **[SOS](http://localhost:5173/sos)** directly or use **SOS · Get help now** on the home page. No registration form is required: select the actual location, optionally speak/type, and send. Voice and AI are optional. A private citizen guest session is created when needed; staff sign-in remains protected. The receipt appears only after the server confirms the request and distinguishes receipt from ambulance assignment. Tracking updates live and reconciles every 15 seconds.

Reopen the same browser to track the request. Guest access uses the existing session policy (up to 24 hours); signing out or clearing cookies removes that access. After sending, use **Save request history with a citizen account** to register or sign into a citizen account in the same browser. Guest incidents transfer to that citizen account and the old guest sessions are revoked. Staff sign-ins do not inherit guest citizen history.

The product now includes an installable web app manifest, app icons, SOS launch screen and home-screen shortcut, plus browser installation guidance. Use **Add RESQ Grid to your home screen** on the SOS screen. Installation support depends on the browser; no app-store package or native background GPS service is included. The existing offline shell can reopen the SOS interface, but new guest sessions and actual delivery require connectivity. No automatic offline delivery is promised by this SOS screen.

A phone cannot reach this Mac through `localhost`. Phone use requires a reachable HTTPS deployment and matching trusted-origin configuration. That deployment and physical phone installation are not configured or verified here. See [the immediate SOS report](docs/IMMEDIATE_SOS_APP_REPORT.md) for verified results and device checks.

## Voice-assisted SOS

Citizen → Request help → **Talk through your SOS**: record a short update with browser speech recognition, or type into Spoken details. Review the transcript, select **Prepare with AI**, then **Use this draft in my SOS**. Confirm the actual map location and send explicitly. No SOS is created by the assistant.

AI drafting runs on this Mac using free Ollama + NVIDIA Nemotron. Install [Ollama](https://ollama.com), keep its local service running, then run `npm run ai:setup` to download `nemotron-3-nano:4b` (about 2.9 GB). The app works without AI; it shows unavailable status and preserves manual SOS. Browser dictation requires a compatible browser and microphone permission; its speech provider may process audio externally. This is not guaranteed offline speech recognition. The app stores no recordings.

The model extracts quoted facts and a reported landmark. Server checks reject details absent from the transcript. It cannot diagnose, choose urgency, set coordinates or dispatch a crew. Users must check for omitted details too. There are no model tool calls or autonomous clinical agents. See [voice and sync verification](docs/VOICE_SOS_AND_SYNC.md) for actual checks and remaining physical-device checks.

## Connection recovery

Response workspaces and immediate SOS tracking show the last successful sync, explicit outage warnings and a retry control. Live events no longer repeatedly cancel in-flight response reads; bursts are coalesced into a follow-up. Reads have a ten-second deadline, retry every 15 seconds and refresh when connectivity/focus returns. Both incident and resource responses must validate before replacing the visible snapshot. Offline-storage failure does not invalidate a successful live sync. A lost mutation response is labelled delivery-unconfirmed, since the server may already have saved it. See [connection recovery checks](docs/CONNECTION_RECOVERY.md).

## Confirmed team messages

Open a request → Response messages. A recipient can choose **Confirm I've read** on another person's message. The sender and currently authorized participants see the confirming person's name, role and time. Reading a page never generates a confirmation automatically; confirmation records receipt, not completion of an action. Repeated confirmations keep the original timestamp and create no duplicates. Closed requests preserve confirmation history and reject new confirmations. This uses the existing free database and live updates, with no messaging subscription. See [verification and limits](docs/CONFIRMED_TEAM_MESSAGES.md).

## Understand a lab report

Citizen → Health records accepts English PDF, PNG/JPEG and UTF-8 text lab reports (5 MB, up to 5 pages). PDF.js and locally served Tesseract read files in the browser; users review the extracted text before consenting to local Nemotron extraction. Each finding includes its exact source quote, a plain-language test description, a clinician question and a MedlinePlus link. Comparisons use only clear two-sided ranges printed in the report; ambiguous entries require manual review. This does not diagnose conditions or recommend medicines.

The existing `npm run ai:setup` prepares the free local model. Report reading assets are prepared automatically by the normal start/build scripts. No cloud AI or paid report service is used. Saving is off by default. Optional saved text/explanations are account-scoped in PostgreSQL and can be reopened/deleted; original files are never stored and health reports are excluded from offline storage. Local database administrators can access saved text. See [report implementation and verification](docs/MEDICAL_REPORT_EXPLANATIONS.md).

## Free components and limits

No paid subscription, paid API, proprietary map key or hosted video account is required. Maps use Leaflet + OpenStreetMap tiles, explicit cached Nominatim search and OSRM routing. Optimization runs locally with OR-Tools and NetworkX. Data uses PostgreSQL/Prisma; offline storage uses IndexedDB/Dexie; consultations use WebRTC/Socket.IO and optional free coturn software.

Public map services have limits and no availability guarantee. Attribution is preserved, searches are globally paced, and tiles are not prefetched for offline use. You can configure compatible self-hosted geocoding/routing endpoints. Hosting, internet access and running a public relay depend on the infrastructure you choose; no paid infrastructure was provisioned or promised here.

## Verification

```sh
npm run build
npm run typecheck
npm run lint
npm run format:check
npm test
# With services running:
npm run verify:live
npm run verify:maps
npm run verify:reports
npm run db:check
npm run test:auth
npm run test:workflow
```

Integration tests create isolated fixture accounts/resources and clean up their records. They cover ownership, concurrent allocation, bed invariants, current telemetry, actual optimizer calls, planning isolation, consultation signaling, durable replay, care and invitation security. Device GPS, actual media and browser outages require separate browser checks; passing an API fixture is not evidence of physical movement or a successful video call. See `docs/PHASE_3_REPORT.md` through `docs/PHASE_7_REPORT.md` for actual results and open checks.

## Structure and configuration

- `apps/web`: React/Vite/TypeScript, four role workspaces, Leaflet, WebRTC, offline continuity.
- `apps/api`: Express/TypeScript, Better Auth sessions, scoped APIs and Socket.IO.
- `packages/shared`: shared Zod input/response contracts.
- `services/intelligence`: FastAPI, OR-Tools and NetworkX.
- `prisma`: schema, checked migrations, booking/capacity constraints.
- `scripts`: macOS setup, supervisor, database, verification, offline build and optional relay configuration.

To use an existing dedicated PostgreSQL database, set `LOCAL_DATABASE=0` and a private `DATABASE_URL`, then run migrations. The embedded package wrapper carries a beta version tag and is a local development convenience. Lockfiles pin JavaScript and Python dependencies. The `effect` override is a security patch for a Prisma dependency. Production hosting is not configured. Recovery/nutrition and later integration work are reserved for the event. There is no Judge Evidence Console.

### Video consultation and private phone checks

Assigned teams can open **Video consultation** from either staff workspace. Camera-unavailable errors can fall back to microphone only, and interrupted calls release capture after a bounded recovery window. See [call recovery behavior and checks](docs/CONSULTATION_RECOVERY.md). See [call verification and device limits](docs/VIDEO_CONSULTATION_CHECK.md) and [private phone-testing preparation](docs/PRIVATE_PHONE_TESTING.md). `npm run phone:check` checks local readiness without publishing anything. No public phone link or TURN relay is active.

### Response messages

Each authorized request now includes a persistent citizen/command/assigned-team conversation, with explicit send confirmation, live updates, safe duplicate retries and older-message pagination. Closed responses are read-only. No external messaging provider is used. See [request messaging and actual verification](docs/REQUEST_MESSAGES.md).

Private one-phone-and-Mac testing can be prepared without opening network access. See [private phone testing](docs/PRIVATE_PHONE_TESTING.md). Crew sharing now survives navigation within the workspace, and live care updates preserve unfinished handover drafts; see [GPS and care synchronization](docs/CREW_GPS_AND_CARE_SYNC.md).

## Multilingual SOS and trusted contacts

SOS supports English, Hindi and Kannada message input and browser dictation language selection. Optional local TranslateGemma translation requires review before an English version is sent alongside the preserved original. Run `npm run ai:setup:translation` once to download the free local model (about 3.3 GB). AI translation can make mistakes; the original SOS remains sendable without it.

Citizen request details and the SOS receipt can create a private tracking link lasting 1, 6 or 24 hours. Contacts see response progress and receiving hospital, with no patient report, messages or precise coordinates. Links are revocable, capped at three active per request, and stored only as token hashes. Share them yourself; no message is sent automatically. A localhost link only works on this Mac; remote sharing still needs reachable HTTPS hosting. See [usage, privacy and verification](docs/MULTILINGUAL_TRUSTED_TRACKING.md). With the local model and app running, `npm run verify:trusted-sos` checks actual translations and restricted tracking with disposable records.

Trusted-contact location sharing: after SOS receipt, create a new private tracking link with **Share my SOS location and assigned ambulance location with this contact** checked. Contacts see the submitted SOS point and fresh GPS from the active assigned crew on OpenStreetMap. Existing links stay status-only. Citizen phone location is not continuously tracked. Crew fixes older than two minutes, disabled sharing and released assignments are hidden. Localhost links work only on this Mac; remote contacts need a reachable HTTPS installation.

## Crew-entered patient vitals

Open an assigned response in Ambulance → Assignments → Patient vitals. Enter the measurement time and only the readings actually measured: SpO2 (%), heart rate (beats/min), respiratory rate (breaths/min), and temperature (Celsius). Leave unmeasured fields blank. Save measured vitals records an immutable, timestamped set attributed to the signed-in crew; it does not collect sensor readings automatically. New crew entries are disabled after response closure. Measurements must be within the last 24 hours; broad input bounds reject impossible entries, not clinically assess the patient.

The assigned hospital sees these readings in the response details and Patient care. Command can read them. Unassigned staff and citizens cannot access this endpoint. Socket notifications and 15-second refresh update the view. Readings over five minutes old are marked as old. No normal/abnormal judgement, diagnosis or complete NEWS2 score is generated. New vitals are not queued in browser offline storage; failed saves remain unconfirmed and must be retried while connected. Identical retries use the same submission key and do not create duplicate measurements.

RESQ Grid saves readings in PostgreSQL whether or not HAPI is available. For the optional local HAPI FHIR R4 adapter, set `HAPI_FHIR_URL=http://127.0.0.1:8090/baseR4` in ignored `.env` and restart the API after starting your HAPI server. This change does not install or launch HAPI. Only loopback destinations are accepted; no hospital or third-party server is contacted by default. No personal credentials should appear in this setting.

The adapter sends a transaction containing a RESQ-namespaced Patient identifier, an emergency Encounter identifier and the measured vital-sign Observations with LOINC codes, UCUM units, measurement times and manual provenance. The Patient resource contains the RESQ patient identifier, not a verified hospital medical-record number or demographic import. It does not automatically merge with existing ArogyaDrishti or hospital patient records. Encounter clinical status is unknown; hospital lifecycle synchronization is not implemented by this adapter. Stable resource IDs make delivery retries idempotent. The UI only confirms HAPI storage after the transaction succeeds and every Observation matches a read-back. This is not a claim of HAPI profile validation. Pending readings remain saved locally; staff can retry the next pending FHIR reading. Each retry handles one oldest pending set to keep requests bounded. There is no background worker.

Verified on 5 December 2026: 11 targeted unit/integration tests, frontend build, type checks and targeted lint passed. Browser entry and reload persistence passed with disposable QA readings; the receiving hospital retrieved the identical values through the running website API. The existing SOS-to-discharge verification also passed. Actual HAPI storage remains unverified because no HAPI service was running on the local endpoint. No physical sensor or real patient measurements were used in verification.

## Response coordination and hospital readiness

Command response pages now provide delayed-response escalations with saved review acknowledgements and explicitly reviewed replacement of delayed, unaccepted crews. Assigned response details include four measured-vitals trend charts. The receiving hospital can maintain a versioned bed, clinician, equipment and arrival-instructions checklist; the assigned crew and command can read it. See [workflow, safeguards and local verification](docs/RESPONSE_COORDINATION.md). These additions require the checked-in database migrations; they do not enable HAPI FHIR or change bed counts through the readiness checklist.

### Competing-arrival second opinion

The receiving hospital can request an independent capacity review when another critical arrival is reported. Command can record a clinician-coordinated plan and review matching alternative hospitals. The first patient’s bed remains reserved; a proposed alternative is not a new booking or completed transfer. Open the active response → **Competing arrival · second opinion**. Command sees **Hospital second-opinion requests** in its response workspace. See [capacity review details](docs/CAPACITY_SECOND_OPINION.md).
