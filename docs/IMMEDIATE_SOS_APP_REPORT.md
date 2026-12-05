# Immediate SOS and installable app

## Citizen experience

The public home page and login screen lead directly to `/sos`. The screen remains reachable even when session loading fails. It does not require a name, email or password before sending an emergency request.

1. Choose **Use my current location**, or select/search a map point or enter both coordinates.
2. Optionally describe what happened or use the existing microphone/Nemotron assistant.
3. Select **Send SOS**. A description is optional; sending without one explicitly records that no further details were provided. AI is never needed to send.
4. After the server stores the request, see the actual reference, status, assigned ambulance/hospital and timeline. Request receipt does not imply a crew has been assigned.

The SOS screen includes a separately labelled India 112 telephone link. RESQ Grid does not call or integrate with 112. The official source for that emergency number is the [Ministry of Home Affairs ERSS page](https://www.mha.gov.in/emergency-response-support-system-erss).

Typing an address or one coordinate no longer substitutes zero for an unknown coordinate. Both coordinates must be valid before a manual point is selected. Search on the public SOS screen obtains a guest session before contacting the protected geocoding endpoint. GPS permission failure leaves manual selection available; no substitute city is used.

## Privacy and account continuity

Better Auth's existing package now enables its [anonymous plugin](https://better-auth.com/docs/plugins/anonymous). Guest sessions are citizen-only, use the existing HttpOnly/SameSite cookie policy, and require no user-entered credentials. Existing citizen sessions are reused; starting guest SOS from an authenticated staff session is rejected instead of signing staff out. Session creation is origin-checked and rate-limited. Request ownership, authenticated live notifications and private tracking are unchanged; a reference alone does not grant access.

Repeated taps share one session-start operation. Submission retries reuse a request key stored in the tab's session storage, with a page-memory fallback if storage is unavailable. Server idempotency prevents duplicate records for the same owner and key. An unconfirmed delivery is visibly marked unconfirmed and can be retried. Guest sessions cannot be created during an outage; the SOS screen does not pretend that an unsent request reached dispatch.

Guest sessions use the current one-day session policy. Keep the same browser; clearing cookies or signing out removes access. Registering or signing into a citizen account from that guest session transfers its incidents transactionally to the citizen's patient record and revokes prior guest sessions. Existing citizen history is retained. Source history actors/audit rows are preserved; guest accounts are not automatically deleted. Staff sign-ins do not inherit guest incident history. Session-bound ownership is enforced on every read and live delivery. The frontend also hides previously loaded records when the session owner changes.

Regression testing caught an expired/revoked-cookie interaction with the anonymous plugin's post-sign-in check. The auth entry handler now removes stale auth-session cookies from the incoming sign-in request after checking that no valid session exists. This preserves fresh sign-in cookies and leaves valid anonymous cookies available for explicit account linking.

## App installation

The existing React app is now prepared as a progressive web app: manifest, 192/512 PNG icons, Apple touch icon, standalone display, `/sos` launch URL and SOS home-screen shortcut. Installation is optional. Where the browser exposes its installation prompt, the screen offers the real prompt. Otherwise it gives platform installation guidance. It never displays a fake installed state.

Supporting browsers can use their Install app / Add to Home Screen action. On iPhone/iPad, use the browser Share menu → Add to Home Screen. Actual behavior depends on browser/platform; see [MDN's installability guide](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable).

The service worker continues to cache public build assets only, including the manifest and icons. Its version now hashes file contents, including the HTML/manifest/icons. It never caches API responses or external map tiles. Staff dashboards load separately from the initial SOS interface to reduce unnecessary parsing during emergency entry.

This is an installable web app, not an Android APK or an iOS App Store package. It does not add background/locked-screen GPS tracking, an offline speech engine, SMS delivery, public emergency-service dispatch, or a public deployment. The complete application remains free of paid APIs and subscriptions.

## Verified results

- Database migration added `User.isAnonymous` without removing existing data. Prisma generation succeeded.
- Full test suite: 75 JavaScript tests and 7 Python tests passed. Eleven new guest SOS checks cover real storage, owner-only reads, retry idempotency, staff-session preservation, CSRF/origin denial, role restrictions, expiry, fresh login after expiry, account saving and old-session revocation.
- Browser: signed out the existing verification citizen, opened SOS without login, entered a marked QA description and supplied coordinates, and submitted. The server returned a real request reference, REQUESTED status, no assigned ambulance/hospital, and live tracking. Reloading restored that request without a login screen. This was a QA request and did not contact emergency telephone services.
- Browser: address plus only latitude left Send SOS disabled. Adding longitude enabled sending. At a 390-pixel viewport, document width remained 390 pixels without horizontal overflow.
- Browser: public map search returned real Nominatim results after obtaining guest access without a login form. Opening the guest voice assistant showed the local Nemotron ready state. The separately loaded citizen workspace opened its guest account-saving guidance correctly.
- `npm run verify:app`: real running website proxy, guest SOS and duplicate retry, authenticated command update, crew/hospital visibility, fresh supplied telemetry, targeted dispatch, hospital confirmation, secure QR acknowledgement, admission, discharge, bed restoration, ambulance release, guest tracking and manifest/icon retrieval all passed. Isolated temporary records were cleaned up.
- Production build, TypeScript checking and lint passed. The build reports a remaining chunk-size advisory. Existing PostgreSQL/Starlette dependency deprecation warnings remain.

## Remaining checks and deployment

Physical GPS capture/movement, spoken microphone transcription, two-device audio/video across mobile networks, OS installation prompts and opening from a physical phone home screen still need device verification. These were not replaced with simulated evidence.

The app is currently served on this Mac's loopback address. A phone cannot reach it through `localhost`. A reachable HTTPS deployment, matching frontend/API trusted origins and a running database/intelligence/model service are needed for cross-device use. No hosting account, paid service or public TURN relay has been provisioned. Restricted mobile networks may still require a reachable TURN relay for video.

With services running, use:

```sh
npm run verify:live
npm run verify:app
npm run verify:voice
npm run verify:maps
RUN_DB_TESTS=1 npm test
```

The application check creates temporary test accounts and resources, refuses to use an existing response network near its supplied verification point, and cleans up its own records. It does not dispatch or edit a real user's SOS.
