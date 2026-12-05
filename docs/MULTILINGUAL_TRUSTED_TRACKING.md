# Multilingual SOS and trusted-contact tracking

Implemented on 3 December 2026. Both features use the existing private local installation and require no paid API subscription.

## Using multilingual SOS

Open `/sos`, or Citizen → Request help. Choose English, हिन्दी (Hindi) or ಕನ್ನಡ (Kannada). Type the original message, or open the optional voice assistant. Browser dictation requests the selected language; actual support and recognition quality depend on the browser and speech provider. No recordings are stored by RESQ Grid. Browser speech providers may process audio externally under the existing explicit speech notice.

Hindi/Kannada messages can optionally be translated into English. Review and edit the English result, then explicitly tick the review checkbox to include it. Editing the original or choosing another language invalidates the prior translation. Pending results from an older message are discarded. Sending the original SOS remains available while translation is pending or unavailable. A location must still be selected, and sending remains an explicit action.

The database preserves the original SOS description and source language separately from the optional English text. Authorized citizen/command/assigned staff views display both. The English text is labelled sender-reviewed and not independently verified. This is translation assistance, not diagnosis, medical triage, an autonomous dispatch agent or a guarantee of linguistic correctness. UI localization covers the language selector, SOS description and key immediate-SOS actions; the entire application is not translated.

Translation uses a separate local model: `translategemma:4b`. The existing Nemotron SOS extraction/report features retain their model. Install Ollama and run:

```sh
npm run ai:setup:translation
```

This downloads approximately 3.3 GB once. `SOS_TRANSLATION_MODEL` can override the model, and `SOS_OLLAMA_URL` must still point to a loopback host. No user text is sent to a cloud translation API. The translation endpoint limits input/output, uses bounded generation and a timeout, checks output shape, rejects unexpected Hindi/Kannada script in English output, and conservatively rejects changed numeric values when the original contains Arabic numerals. English number words zero through ten are recognized as equivalent values (for example, `2` → “Two”); other ambiguous numeric forms can require manual fallback. These checks cannot prove that a translation is semantically correct; human review and the original text remain essential. All-fact preservation across arbitrary messages is unverified.

The implementation follows the [official TranslateGemma prompt guide](https://ollama.com/library/translategemma) and [browser speech-language API](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/lang).

## Using trusted-contact tracking

After SOS receipt, choose **Create private tracking link** under **Keep someone you trust informed**. The same section is available in a citizen's request details. Select a lifetime of 1 hour (default), 6 hours or 24 hours. Choose whether to share locations, create the link, copy it and share it yourself. No email, SMS or message is sent automatically. The raw link is shown only at creation, so copy it before leaving; the owner can revoke it later without retaining the token.

A contact opens `/track#<secret>` without registering or signing in. The read-only page displays current response status, status timestamps and receiving hospital name. It polls every 15 seconds, refreshes on focus/connectivity return and distinguishes the last checked time from an actual response event. It excludes the citizen's name, original/translated SOS, clinical records, messages, internal decision notes and staff identities. New links can optionally include the SOS map point and fresh GPS from the active assigned ambulance. The checkbox is visible before creation; existing links remain status-only. SOS coordinates are the submitted point, not continuous citizen-phone tracking. Ambulance coordinates require crew GPS sharing and a fix no older than two minutes; released/closed journeys hide ambulance GPS. The map uses OpenStreetMap, with a coordinate/link fallback.

Anyone holding the link can view or forward it. It is a bearer capability, not proof of the viewer's identity. The owner must choose a trusted recipient. Revocation/expiry blocks subsequent server reads; an already open page removes its last status when the next check reports unavailability. During an outage it warns about stale data and removes the last status after its known expiry. Previously viewed information cannot be recalled.

Only the current citizen owner can create/list/revoke links. Staff and unrelated citizens cannot. At most three unexpired, unrevoked links can exist per request. A database row lock makes the count/create operation safe under concurrent creation. Closed requests cannot create new links; existing links can show the final status until expiry or revocation. Ownership follows the request when a guest converts into a citizen account.

Tokens use 32 random bytes; PostgreSQL stores only their SHA-256 hashes. The fragment keeps the token out of the HTTP navigation URL. The viewer sends it only in a POST body, without session credentials. Responses are `no-store`, and the service worker does not cache tracking data. Missing, unknown, expired and revoked tokens receive the same unavailable response. Public reads have a bounded per-connection-address rate limit; forwarded IP headers are not trusted. Management retains the existing authentication and trusted-origin checks.

The Mac remains private on localhost. A localhost link cannot work on another person's phone. Real remote sharing requires a reachable HTTPS deployment and appropriate configuration; this change does not expose the Mac or provision hosting.

## Verification

`npm run verify:trusted-sos` exercises actual local-model Hindi/Kannada translation and the running website proxy/API/PostgreSQL. It creates explicitly synthetic guest/request data, checks original/English persistence, signed-out restricted tracking, status propagation and revocation, then removes its records. Its sample translations are smoke checks, not a language-quality benchmark.

Automated regressions cover original-language persistence; authorized staff visibility; denial to unrelated accounts/staff; token hashing and metadata-only listing; output data minimization; unauthenticated management; origin/lifetime validation; server expiry; idempotent revocation; concurrent link limits; actual browser-language selection settings via a recognition fixture; translation review/invalidation and stale-result cancellation; and viewer expiry/revocation/outage handling.

Normal in-app browser controls verified Kannada labels, a clearly marked original-language SOS and server receipt, private link creation, the restricted contact page and revocation removing previously displayed response data. Only the explicitly marked test request and its disposable guest account were removed. No physical Hindi/Kannada speech recording or external-phone tracking was tested.

Final automated checks: 160 JavaScript/TypeScript tests and 7 Python tests passed (167 total), including real local database integration. Build, TypeScript compilation, lint and formatting passed. Existing bundle-size and dependency-deprecation advisories remain. The running-model verification passed all four synthetic cases: Hindi and Kannada location descriptions preserved “near the bus stop/station”; Hindi and Kannada negation/quantity descriptions preserved “not having breathing problems” and “Two people have been injured.” The live proxy/API/database check also passed original-text persistence, restricted public status, status propagation and revocation. A final browser check showed the Kannada message “ನನಗೆ ಸಹಾಯ ಬೇಕು. ನಾನು ಬಸ್ ನಿಲ್ದಾಣದ ಬಳಿ ಇದ್ದೇನೆ.” alongside “I need help. I am near the bus station.” and an explicitly checked review control. The original remained unchanged. These samples do not establish correctness for arbitrary speech or translations.

## Location-sharing correction — 3 December 2026

The first tracking implementation intentionally omitted coordinates, which did not meet the expected location-tracking workflow. A per-link `shareLocation` permission now controls SOS and assigned-ambulance coordinates. Existing database rows default to false, preserving their original access. Create a new link with **Share my SOS location and assigned ambulance location with this contact** checked. Revoke any old link no longer needed. Links still require a reachable website; localhost is limited to the Mac.

Real database/API checks covered permission isolation, changing crew coordinates, stale GPS, stopped crew sharing, released assignments and revocation. Normal in-app browser controls confirmed the OpenStreetMap tiles, red SOS marker, blue assigned-ambulance marker, timestamp and accuracy on a synthetic request. Test records were removed. Physical GPS movement and remote-phone access were not tested.
