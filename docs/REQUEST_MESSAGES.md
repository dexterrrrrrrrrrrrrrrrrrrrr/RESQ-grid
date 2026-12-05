# Request-specific response messages

Added and checked on 1 December 2026. Uses the existing local PostgreSQL/API/live-update stack; no paid provider or public access was added.

## Use

Open a request in any authorized workspace and find **Response messages**. Citizen SOS tracking also includes the conversation. Send practical coordination details such as an entrance or access directions. Citizens and command can communicate before assignment; only the assigned crew and hospital gain access afterward. Messages remain readable after closure, with new sends disabled. This is an operational text channel, not a substitute for emergency services or clinical advice.

## Behavior and access

- Server checks the current session and request ownership/assignment on every read and send. Unrelated accounts cannot read or write, and the client cannot choose a sender identity or role.
- Messages persist with sender name, role and timestamp. The sender ID is stored for ownership/rate/idempotency checks but is not returned in public message responses. User-entered content renders as plain React text.
- A confirmed message means the server saved it. No read receipt or guarantee that a human has seen it is displayed.
- Failed delivery keeps the typed text on the page. Retrying unchanged text uses the same message reference; a conflicting reuse is rejected. Drafts are neither saved offline nor placed in the offline mutation queue. Reloading discards an unsent draft.
- Live incident notifications refresh the thread. Fifteen-second polling and focus refresh reconcile missed updates. Offline/read failures visibly mark messages as potentially stale.
- History loads in pages of 50 with **Load earlier messages**. Page cursors are checked against the current request. Messages have a 1,000-character limit and a server-enforced limit of 20 new messages per sender/request per minute. An already saved retry does not consume another message.
- Responses close on completion/cancellation. Original message retries can still confirm an already saved message after closure; new messages are refused.

## Verification

- Full suite: 100 JavaScript/TypeScript tests and 7 Python tests passed, 107 total.
- Regression checks: anonymous/foreign/unassigned access rejection, spoofed sender/invalid text rejection, concurrent identical retries, conflicting retries, assigned-team access, recipient visibility, closure, pagination/cursor isolation and rate limiting.
- Running-website journey verified citizen message creation, duplicate retry, command visibility, refusal of unassigned crew access, assigned crew read/reply and citizen receipt. The existing dispatch, QR handover, admission/discharge and capacity restoration journey also passed. These use isolated fixture accounts and supplied coordinates.
- Browser: command sent a clearly labeled QA message through the actual composer. The interface confirmed it only after persistence and retained it after reload. The fixture citizen read it through the API and replied; the reply appeared on the command page without a reload. The QA thread/request/account were then removed; existing user requests were preserved.
- Build, type checking, lint, formatting and private-service health passed. Existing bundle-size and dependency deprecation advisories remain.

## Product assessment limits

This feature does not certify real emergency deployment. Phone installation, continuous physical GPS tracking and two-phone video across independent networks remain unverified. The actual response network still needs participating staff, live GPS and real hospital capacity. No public HTTPS endpoint or TURN relay is active. Adding a feature or passing local tests alone does not establish a 10/10 product or predict a jury score.
