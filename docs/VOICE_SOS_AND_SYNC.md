# Voice SOS and synchronization verification

## What changed

The citizen request form now offers browser microphone dictation, editable transcript, optional spoken follow-up prompts and local NVIDIA Nemotron drafting. AI uses Ollama at a loopback address only. No paid API or hosted model key is required. The default model is `nemotron-3-nano:4b`; `SOS_MODEL` and `SOS_OLLAMA_URL` are optional local settings. `npm run ai:setup` downloads the model after Ollama is installed.

The assistant returns exact quotes from the transcript. Server validation rejects fabricated quotes and invalid structured output. A landmark is a text hint: it never sets GPS or geocodes automatically. The operator still reviews every detail, selects actual location and sends the SOS. AI failure, timeout or busy status leaves typed/direct transcript input available. No incident is created by drafting. Requests require a citizen session, trusted origin and valid shared input; model requests are serialized and rate limited. Transcripts are not written by the drafting endpoint, and no recordings are stored by the app. A final submitted SOS is stored normally.

Browser speech recognition is English (India), requires microphone permission and compatible HTTPS/localhost access, and may use the browser vendor's remote speech service. It is not an offline transcription engine. Nemotron drafting itself runs locally. Optional spoken prompts use browser speech synthesis. This feature is a user-controlled assistant, not an autonomous clinical agent.

Successful vehicle/hospital registration, crew GPS changes, bed capacity edits and discharge now emit an authenticated resource-change notification. Staff workspaces immediately reload their scoped data. Existing incident updates and 15-second reconciliation remain. Refreshes cancel superseded requests so late responses do not replace newer data. The connection strip checks actual server readiness every 15 seconds and after a browser online event.

## Actual results

- At investigation start the website/API/database were stopped while an orphan intelligence service was still running. The complete built-product supervisor was restored; database data was preserved.
- Full suite: 64 JavaScript tests and 7 Python tests passed, including authentication, care, capacity, current GPS, dispatch, secure handover, consultation signaling and the new resource-change event.
- New assistant tests cover transcript evidence, unsupported details, missing location, role denial, bad input, rate limits, local-only model settings, model failures and speech error messages.
- `npm run verify:voice` passed through the running website proxy with a temporary citizen account and real local Nemotron inference. First measured request took about 10 seconds. The test confirmed zero incidents created and removed its account.
- Browser: Citizen → Request help displayed the model ready state. Typed verification transcript → Prepare with AI returned a real draft and landmark. Use this draft copied into What happened; Send help request stayed disabled without a selected location. Closing the form left zero requests for the verification citizen. No emergency was sent during this check.
- `npm run verify:sync` passed through the running website proxy: temporary crew registration and supplied GPS coordinates persisted, command received immediate Socket.IO updates, and its network query contained that same crew location. Temporary accounts and vehicle were removed. Supplied verification coordinates do not prove physical device GPS capture.
- `npm run verify:live` passed frontend, proxy, database readiness and intelligence health checks.
- `npm run verify:maps` passed real OpenStreetMap tiles, Nominatim search, OSRM geometry and road-time matrix checks.
- Build, type checking, lint and formatting checks passed. The build still reports a bundle-size advisory. Tests report existing PostgreSQL client/Starlette deprecation warnings.

## What still requires devices

Physical microphone transcription, actual movement from a device GPS sensor, and two-device camera/audio transmission across different networks are not proven by these checks. Test these with the intended browsers/devices before presenting them as verified. Chrome microphone permission and macOS privacy settings may need user action. Voice provider availability varies by browser.

Existing crew/hospital WebRTC consultation remains available on a selected assigned incident. Both assigned crew and receiving hospital open that incident and join the consultation. Signaling authorization tests pass. No public TURN relay or multi-device HTTPS deployment is configured here; restrictive mobile networks can prevent media connections. Free coturn software is supported, but a reachable machine is still needed.

## Recheck locally

Keep `npm run preview:product` running after a build; avoid a second supervisor on the same ports. Start Ollama separately if it is not running. Then use:

```sh
npm run verify:live
npm run verify:maps
npm run verify:voice
npm run verify:sync
RUN_DB_TESTS=1 npm test
```

The two new verification scripts use temporary accounts and clean up only their own records. They do not seed a live response network or alter existing incidents. `verify:voice` deliberately fails if the model is unavailable instead of substituting a fake response.
