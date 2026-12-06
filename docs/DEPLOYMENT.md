# Vercel + Render deployment

## Live deployment — 6 December 2026

Website: https://resq-grid-anurag.vercel.app

API: https://resq-grid-api-04wd.onrender.com

Intelligence: https://resq-grid-intelligence-04wd.onrender.com

Both hosting accounts were confirmed against the owner-requested account before creation. Vercel uses Hobby; Render uses two free web services and one free PostgreSQL database in Singapore. No paid upgrade was enabled. Database external access is denied; the API uses Render's private database connection. Secrets were generated and retained by Render.

The cloud database is new. Local accounts, passwords and patient data were not uploaded. Command Center owner provisioning and hosted role workflows remain pending; local staff credentials cannot be assumed to work online.

## Deployment order

1. Create a Vercel project named RESQ Grid in the owner's Hobby team, linked to this GitHub repository with the repository root as its root directory. Reserve its production HTTPS domain without deploying the incomplete configuration. Use Node 22.22.2 or a compatible supported version. Add `VITE_REALTIME_TRANSPORT=polling` as a production build variable.
2. Validate and apply the repository's `render.yaml` in the correct Render workspace. It defines two free web services and a free PostgreSQL database. If the workspace already has a free database, stop instead of creating a paid replacement. Set `WEB_ORIGIN` to the exact production Vercel origin (no trailing slash); `INTELLIGENCE_URL` references the intelligence service’s `RENDER_EXTERNAL_URL` through the Blueprint. Generated tokens and database credentials stay in Render, not this repository.
3. Render builds the API client and applies the checked migrations before starting. No local database, account, patient record or `.env` file is uploaded. A new cloud database starts empty. Free web services do not support pre-deploy jobs, so the single API instance runs migrations at startup.
4. Run `node scripts/vercel-config.mjs https://ACTUAL-API-HOST.onrender.com` with the assigned API origin. This creates `vercel.json`, preserving `/api/auth/*`, stripping `/api` for other API routes, and routing page navigation to the SPA. Commit and push the reviewed deployment configuration before deploying Vercel. Public frontend variables must never contain secrets.
5. Verify through the Vercel URL: sign-in and sign-out cookies; role restrictions; actual PostgreSQL persistence; two simultaneous browser sessions receiving updates; clinician-coordinated reservation workflow; Socket.IO polling and WebRTC signaling; `/api/ready` showing database and intelligence checks. `/health` is liveness only. Test physical GPS and media separately before claiming them verified.

## Free-plan limits

Render free services sleep after 15 minutes without inbound traffic. Waking can take about a minute and initially exceed this application's request deadlines. Two services share the workspace's 750 monthly free-instance hours. Free Postgres expires after 30 days, has a 1 GB limit and no managed backups. This is not one-year cloud retention. Export data before expiry; do not rely on a free deployment for real emergency dispatch. Source: https://render.com/docs/free

The Node API and OR-Tools optimizer can be deployed here. Local Ollama/Nemotron and TranslateGemma models do not move to Render automatically and do not fit this free-service memory budget. Voice drafting, report AI and translation need a separately reachable, protected inference service before they can work online. No inference API has been purchased or exposed. HAPI FHIR and TURN remain optional external services and are not provisioned by this Blueprint.

## Sessions and realtime

The frontend uses same-origin `/api` rewrites, keeping session cookies on the Vercel origin. Hosted builds select Socket.IO HTTP polling instead of attempting a WebSocket upgrade through the frontend proxy. Signaling still authorizes each assigned participant; video/audio remains WebRTC peer-to-peer. A restrictive network can still require TURN. Keep the local default realtime transport unchanged. Recheck cross-origin headers and session behavior in the deployed browser; a build pass alone is not proof of hosted authentication.

## Current verification

Three deployment regression tests, all workspace type checks, targeted lint and the production build passed. Render validated and applied the Blueprint; both services reached live status. Vercel production deployment `dpl_2D3Ty4EEnwMpwz7UCcZ1Sexc8jKe` reached READY from commit `6ddecd8d4e083acd8e1d9c826a13070f2e0fb6ea`. Render deployed service configuration from commit `9386505c04ef294838819a8913c1c24c6e0c57a2`.

Actual public HTTPS checks returned:

- `/`, `/login`, `/sos`: HTTP 200, frontend HTML served. This verifies serving/routing, not visual rendering.
- `/api/ready`: HTTP 200 with `status: ready`, `database: true`, `intelligence: true`. This checks the hosted database and intelligence through the frontend proxy.
- `/api/auth/get-session`: HTTP 200 with `null` for a signed-out request. This verifies auth routing, not a completed login.
- Direct intelligence `/health`: HTTP 200.

Hosted account creation, sign-in, role workflows, realtime delivery, persistence across restart, physical GPS, camera QR scanning and actual media have not been verified in this deployment. Successful readiness must not be presented as proof that every product feature works online. Local AI inference, external HAPI FHIR and a TURN relay are not provisioned.

## NVIDIA-hosted SOS drafting

The API supports `SOS_AI_PROVIDER=nvidia`, `NVIDIA_SOS_MODEL=nvidia/nemotron-3-nano-omni-30b-a3b-reasoning` and a private `NVIDIA_API_KEY` supplied in Render's API-service environment. These dashboard-owned variables are deliberately omitted from the Blueprint, which preserves omitted existing service variables. Never put the key in a `VITE_` variable, commit it or paste it in chat. Keep `SOS_AI_PROVIDER=ollama` for local inference.

Only SOS drafting uses this hosted provider. Report explanation and Hindi/Kannada translation still use their existing local models. The UI requires explicit consent to send the editable SOS transcript to NVIDIA; raw audio and device-location fields are not included in this request. Location words typed/spoken into the transcript are included. Browser speech recognition has its own provider and permission. The model extracts exact user quotes, and the API rejects invented facts. Users review the draft and explicitly send the SOS; inference does not create an emergency, choose severity or dispatch a team.

The status endpoint checks the model catalog, not successful inference. Verify an actual synthetic draft after deployment before claiming NVIDIA inference works. NVIDIA account credits, access and rate limits apply; no payment, subscription or paid fallback is enabled by this integration. Provider failures leave manual SOS available.

## Initial Command Center owner

For an empty staff installation, the API supports one-time server-side owner provisioning with `BOOTSTRAP_COMMAND_OWNER=1`, `BOOTSTRAP_OWNER_EMAIL` and private `BOOTSTRAP_OWNER_PASSWORD` (12–128 characters). An existing Command Center account prevents all further bootstrap changes. The operation locks and commits user role, hashed credential and session revocation in one transaction; it has no HTTP endpoint and does not grant privileges through public signup. It does not mark email as verified. Remove or blank the bootstrap variables after verifying login. Never commit the password or use this as an ongoing password-reset mechanism.
