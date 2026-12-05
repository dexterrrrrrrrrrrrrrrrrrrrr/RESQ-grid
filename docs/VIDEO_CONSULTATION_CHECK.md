# Crew–hospital video consultation

Checked on 1 December 2026 against the private local installation.

## Finding and using the call

- Crew: `/ambulance/consultations`.
- Receiving hospital: `/hospital/consultations`.
- Both workspaces have a **Video consultation** navigation item and an overview link. Hospital patient care also links to it.
- Command must first assign the request to an ambulance and receiving hospital. Each team signs in with its own staff account, selects the same active request and chooses **Join consultation**.
- Allow microphone/camera access in a supported browser. **Join with microphone only** works without requesting a camera. Mute, camera pause, leave and shared end controls remain available.
- Completed/cancelled requests cannot open a consultation. Citizens, command accounts and unrelated staff cannot join a staff call. One participant per role can join at a time.

## Changes

Joining can be cancelled while permission or network requests are pending. Late results from an abandoned attempt cannot replace a newer call; any late acquired tracks are stopped. Join/signaling acknowledgements have eight-second deadlines. Failed signaling or media connections stop local capture. Leaving, changing request or unmounting the call releases the camera/microphone and closes its connection.

Ending stops local capture immediately and waits at most five seconds for server confirmation. The interface distinguishes a confirmed shared end from leaving without confirmation.

Incoming audio/video indicators use changes in browser inbound RTP byte counters over five-second samples. They measure arriving data; they do not certify decoded video, audible sound or clinical suitability. Failed activity checks reset the indicators instead of retaining a stale “receiving” state. Existing bitrate reduction and audio prioritization remain in place.

## Actual verification

- Production build, TypeScript, lint and formatting checks passed.
- Full suite: 97 JavaScript/TypeScript tests and 7 Python tests passed (104 total).
- Real database/socket test checked assigned-role access, refusal of unrelated accounts and a duplicate crew participant, offer forwarding, shared end notification, persisted end status and refusal to rejoin an ended call. Its SDP is explicitly a signaling fixture, not proof of a media call.
- Native Chrome, isolated incognito session: signed in with temporary crew and hospital verification accounts. Both consultation pages rendered their assigned QA request and join controls. The crew session was observed waiting for its partner with no incoming data, then in the ended state with microphone capture no longer indicated. This was not a two-device video test.
- In-app browser: command account was correctly refused access to the ambulance consultation route.
- Local frontend proxy, database, API and intelligence readiness passed. All temporary QA accounts, request and resources were removed; existing user requests were preserved.

Existing build output includes a large-bundle advisory. Test output includes PostgreSQL client and Starlette/httpx deprecation warnings; checks passed.

## Remaining device checks

No public HTTPS endpoint or reachable TURN relay was configured or started. Camera video and an actual two-phone consultation across separate mobile networks remain unverified. Both teams need a reachable, trusted HTTPS address for phone testing; localhost on a phone reaches that phone. A relay may be needed when direct connections are blocked. No paid provider or recording service has been added.

Implementation references: [Socket.IO acknowledgement timeouts](https://socket.io/docs/v4/emitting-events/), [browser incoming byte counters](https://developer.mozilla.org/en-US/docs/Web/API/RTCInboundRtpStreamStats/bytesReceived).
