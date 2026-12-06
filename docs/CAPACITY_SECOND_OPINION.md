# Hospital capacity second opinion

A receiving hospital can report a competing critical arrival against an active reserved response. The operator selects the competing arrival's specialty and writes the capacity conflict without patient identifiers. Percent criticality is not calculated or used to preempt a reservation.

Command receives a pending review queue. A different staff account records an operational second opinion after attesting that the responsible clinician was consulted. This attestation does not verify clinician identity or deliver a clinical consultation; the existing video consultation remains available for assigned crew and hospital. Crew can read the review.

Alternatives are other registered facilities reporting an available GENERAL_BED, the requested specialty, and a hospital-role owner within 50 km of fresh sharing crew GPS (otherwise the original SOS point). The top ten are sorted by straight-line distance. A stale capacity report's timestamp is visible; staff must contact the hospital. ICU/equipment availability, traffic and the competing arrival's actual position are not inferred.

Command can retain the original reservation or propose an alternative for the competing arrival. Saving an alternative rechecks capacity, specialty, ownership and radius in a serializable transaction. It does not reserve, transfer, cancel, discharge or redirect either patient automatically. Receiving hospital acceptance and clinical decisions require direct coordination. No new external patient's record is invented. A proposed referral is not a completed dispatch.

Requests persist in PostgreSQL, have idempotent client keys, and allow one pending review per response. Decisions use version and pending-state checks, prohibit self-review, and record actor/time/opinion plus status history/audit. Closed responses are read-only. Authenticated assigned crew/hospital and Command can read; unrelated accounts and citizens cannot. Queue notifications are provided through normal 15-second/focus/reconnect refresh; this is not paging or guaranteed alert delivery.

## Verified locally

The additive nineteenth migration applied to the running local PostgreSQL database. Sixteen targeted escalation, readiness and capacity-review tests passed, including authorization, request replay, a single pending review, incompatible or exhausted alternatives, independent review, stale versions, concurrent decisions, closure and unchanged reservation/bed counts. Type checks, targeted lint and the production build passed (existing large-chunk warning remains).

A disposable hospital browser account submitted a TRAUMA competing-arrival request. A separate Command account saw the queue and a matching reported alternative, could not save without the coordination checkbox, and recorded a referral proposal. Reloading the hospital showed the saved opinion, reviewer and facility; the original bed remained reserved. All disposable accounts/resources were removed afterward. This verifies an operational review workflow, not a real clinical consultation or real external-hospital acceptance.
