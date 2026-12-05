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

## Mac-only follow-up verification — 1 December 2026

The temporary Wi-Fi supervisor was stopped and the normal loopback-only product restarted. No certificate trust was installed. Two actual Chrome browser profiles (crew in Incognito, hospital in Guest) joined an explicitly marked temporary QA assignment. These were real browser media sessions using the Mac FaceTime HD camera and built-in microphone, not mocked devices or fixture SDP.

Both interfaces reached Connected and independently reported increasing incoming audio and video RTP bytes. Native remote-video controls changed from Play to Pause after manual playback. Mute/unmute and camera pause/re-enable controls changed state. Ending from the hospital reached Consultation ended on both sides; persisted consultation rows had ENDED status and end timestamps, and browser capture indicators cleared. This proves local media transport and browser playback state. The automated operator cannot certify human-audible clarity or visual clinical quality. Different devices and mobile-network/TURN behavior remain unverified.

Chrome blocked remote autoplay. The product now displays an explicit Play response audio and video action when this happens and clears the playback prompt on successful playback or the video's playing event. A focused DOM regression reproduces autoplay rejection, manual retry and capture release on unmount.

The crew also received real device-derived Mac location fixes (approximately ±35–37 metres) that persisted in PostgreSQL and appeared in the command workspace. Sharing continued while navigating to consultations. Final persisted sharing state was false. The QA site's initial coordinates were supplied fixture coordinates, separately labelled; they were not claimed as GPS. Actual phone movement remains unverified.

Only the temporary QA accounts, assignment and resources were removed. Existing user requests were preserved. No media recording was created. Mac-only service readiness passed after returning from Wi-Fi mode.

Follow-up checks: production build, lint and formatting passed. Final suite: 112 JavaScript/TypeScript tests plus seven Python tests passed (119 total). The existing bundle-size advisory and dependency deprecation warnings remain.

## Fresh successful repeat on 3 December 2026

Normal native Chrome controls verified a real FaceTime HD camera/built-in microphone call with crew in Incognito and hospital in Guest. Both interfaces reached Connected and independently indicated receiving audio and video RTP data. Hospital microphone and camera controls toggled off/on. Crew End consultation reached Consultation ended on both sides, capture indicators cleared and PostgreSQL recorded ENDED with an end timestamp. Real crew GPS also persisted, continued across workspace navigation and appeared on a temporary trusted-contact page before sharing was explicitly stopped. Test records were removed. No public exposure, terminal browser automation or recording was used. See `LOCAL_VERIFICATION_2026_12_03.md` for full results and limitations, including the earlier failed browser attempt and unverified cross-network/human-audible quality.
