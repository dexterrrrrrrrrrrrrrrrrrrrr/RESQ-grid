# Account and portal checkpoint

Date: November 30, 2026 (Asia/Kolkata).

The user directed that RESQ Grid is the final product. Public pages contain no practice/prototype labels or development phase numbers. Earlier foundation reports describe their historical state; they do not describe the current product designation. The user gave permission to proceed with development; official event-rule text has not been independently reviewed.

## Verified account behavior

- Better Auth 1.7.29 runs locally with Prisma/PostgreSQL. Passwords use the library's hashing; generated authentication secrets remain in ignored local configuration.
- Public registration creates a citizen. Privileged roles are server-owned and cannot be supplied through signup or account editing.
- HTTP-only, SameSite=Lax cookies; stored sessions last 24 hours and are checked against the database. Cookie-only session caching is disabled.
- All authentication write requests require a trusted Origin. The Express boundary overwrites the IP header used for rate limiting.
- Four separate role-specific portals, account settings, profile editing, sign-out and revoke-other-sessions controls.
- Actual empty states and clear coming-soon labels for emergency features before the next checkpoint.

## Evidence

The real PostgreSQL authentication suite passed 11 tests covering anonymous rejection, all four role permission combinations, password hash storage, session reuse, expired sessions, logout revocation, privilege escalation attempts, public signup, profile editing, cross-origin rejection, invalid passwords and rate limiting. The initial cross-origin test exposed that the library did not reject cookie-less registration from an untrusted origin; explicit Express Origin enforcement fixed it and the suite passed afterward.

Browser testing used an isolated synthetic account at 127.0.0.1, keeping the user's localhost form and session separate. Signup opened the citizen portal, reload retained the session, a profile edit persisted, visiting the hospital URL was rejected and logout returned to sign-in. Browser testing found that profile refresh remounted the account view and hid the save confirmation; the portal's loading dependency was narrowed to account identity and role to fix it.

The existing foundation build/typecheck/lint checks passed alongside the account work. Demo accounts for four roles were generated with random local-only passwords at `.local/DEMO_ACCOUNTS.md`; no passwords are in source control.

## Next checkpoint

Connect the four verified workspaces through a persisted SOS → assignment → ambulance journey → hospital confirmation → completion workflow. Preserve account permissions and the foundation health checks. Advanced AI, optimization, report analysis and WebRTC remain outside the core workflow.
