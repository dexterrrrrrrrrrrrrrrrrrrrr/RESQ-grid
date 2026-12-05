# Private phone and Mac testing

The default app remains on loopback. The optional Wi-Fi setup is prepared but has not been activated. No tunnel or public deployment has been created, and no certificate trust was installed. One phone and this Mac can test both ends of a consultation on the same Wi-Fi.

## Prepared setup

`npm run phone:lan:prepare` creates an ignored `.local/phone-tls` folder containing a private test CA and a server certificate valid for seven days, restricted to the Mac's exact private IPv4 address. It starts no listeners. It detects a single private interface or accepts `RESQ_LAN_IP` when multiple interfaces exist, and rejects public, wildcard and loopback addresses. It refuses to replace an existing CA folder. Use `openssl verify -CAfile .local/phone-tls/ca.pem .local/phone-tls/server.pem` to verify the chain.

Only `ca.pem` may be transferred to the devices. Never transfer or commit either `.key` file. Trust installation must be done manually by the device owner. On iPhone, install the CA profile and enable its full trust in Settings → General → About → Certificate Trust Settings. On the Mac, import the CA into Keychain Access and trust it for SSL. Android installation varies by device and work-profile restrictions. Do not bypass browser certificate warnings: GPS, camera and microphone require a trusted secure context.

## Activation is a separate approved step

Before activation, obtain the owner's approval for access from other devices on the Wi-Fi. Stop the existing local services normally; the launcher refuses occupied ports rather than killing processes. Build first, then run `npm run phone:lan:start`. This starts the existing supervisor with the website bound to the prepared private address on port 5173 over HTTPS. API, PostgreSQL and intelligence remain loopback-only. The API and WebSocket proxy use the same HTTPS origin and authentication trusts that exact origin. All participants must open the printed address and sign in there; localhost cookies do not transfer. No data is reset.

Other devices on the Wi-Fi can reach SOS and sign-in while this runs. Staff records still require their authorized sessions. No public tunnel is created. The certificate address must still belong to this Mac and must not be expired. If Wi-Fi changes or the certificate expires, stop testing, remove the obsolete trust on both devices, archive/remove only `.local/phone-tls`, and prepare a new CA. Do not delete `.local/postgres`.

Ctrl+C stops the supervisor's managed services. `npm run preview:product` returns to the normal loopback setup. Remove the test CA trust from the phone and Mac after testing.

## Acceptance checks

1. Use consented test requests and actual test-team resources, with no patient information. Open the chosen HTTPS address on both devices. Confirm there are no certificate warnings and GPS/camera permissions are available.
2. On the phone, sign in as crew, register the real vehicle and explicitly start sharing. On the Mac, open the command center. Confirm a newly received fix with timestamp and accuracy. Move between crew map, consultations and account pages: sharing should continue. Stop sharing and confirm the command center updates. Lock/background the phone separately and observe whether updates pause; do not assume background tracking.
3. Have the command center assign an eligible request using actual available beds and fresh crew telemetry. Do not fabricate resources to make dispatch pass. A single Mac browser session can switch between command and hospital, or use separate private browser profiles.
4. Join the same assigned consultation from the phone as crew and the Mac as receiving hospital. Verify visible video and audible speech in both directions; a connected label alone is insufficient. Test mute, camera off, audio-only, leave/rejoin and shared end. Confirm capture indicators disappear after leaving.
5. Edit a handover on one device and verify it appears on the other. Create an unsaved draft, then change the saved record on the other device. Confirm the draft is preserved and the conflict requires review. Test messages, hospital confirmation, QR handover, admission and discharge.
6. Restrictive networks may need a reachable TURN relay. Free coturn software is supported, but no public relay is provisioned. This setup does not establish cross-mobile-network reliability.

No successful physical phone test or two-device call is claimed. The prepared certificate chain has been verified locally; Wi-Fi activation, manual trust and physical checks remain pending.

The older `phone:preview` command remains a loopback-only origin preparation option for a separately approved HTTPS routing arrangement. `phone:check` checks local readiness without publishing.
