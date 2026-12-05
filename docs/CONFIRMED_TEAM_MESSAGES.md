# Confirmed team messages

Implemented 1 December 2026. This adds explicit acknowledgements to the existing request-specific messages in citizen, command, ambulance and hospital workspaces, including immediate SOS tracking. A message recipient selects **Confirm I've read**; authorized participants can see the confirming name, role and time. Opening a request does not send an acknowledgement. Confirmation is a deliberate receipt, not proof of understanding or completed action.

## Behavior and privacy

- PostgreSQL stores one acknowledgement per message/account, protected by a unique constraint. Retries return the existing acknowledgement and preserve its timestamp. Identity comes from the authenticated session, not user-supplied fields.
- Every read and acknowledgement checks current incident authorization. Citizens see only their requests; crew/hospital users need the current assignment; command retains coordination access. Message IDs must belong to the requested incident. Senders cannot acknowledge their own messages.
- Closed requests reject new acknowledgements. Repeating a previously successful acknowledgement is safe after closure, without creating or changing a receipt.
- Confirmations retain the name/role at confirmation time. Public message responses expose no internal sender/reader account IDs. Receipts cascade when their parent message is removed.
- The existing incident notification refreshes the most recent message page, with a 15-second polling fallback. Earlier loaded pages may have older receipt information; reopen the request and load earlier messages again to refresh them. Connection or history errors are shown, rather than treated as evidence of delivery.
- Acknowledgements require a live authenticated request; they are not queued offline. Failed or timed-out confirmation attempts stay unconfirmed in the UI and can safely be retried. No automatic dispatch, clinical decision or outbound SMS/email is triggered.

## Verification

`RUN_DB_TESTS=1 npm test`: 120 TypeScript/JavaScript tests and 7 Python tests passed (127 total). The added integration scenario checks no acknowledgement on reading; missing-session denial; unrelated-user and unassigned-team denial; forged-identity rejection; self-confirmation rejection; concurrent retry idempotency; sender-visible persistence; independent crew confirmation after assignment; cross-incident message denial; and closed-request behavior. Fixtures are isolated and cleaned up.

Native Chrome used a disposable citizen account and a synthetic request/message from a disposable command account. The recipient clicked the actual confirmation button, saw the named/time-stamped receipt and retained it after a full browser reload. A separate authenticated sender request and direct database check verified the same receipt and exactly one stored row. These browser fixtures were removed afterward. No real patient request was changed.

Build, type checks, lint and formatting checks passed. Local frontend/proxy/API/database/intelligence health checks passed. Phone and cross-network behavior were not tested in this change. There is no claim of 9/10 clinical readiness or guaranteed emergency message delivery.
