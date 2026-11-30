# RESQ Grid 2.0

RESQ Grid connects citizens, ambulance crews, hospitals and a command center through one emergency response journey. Citizens submit SOS requests with a location; command assigns an available crew and reserves a hospital bed; crews update their response; hospitals confirm and admit the patient. Each authorized workspace receives live updates and a persistent timeline.

## Start on macOS

Requirements: Node 22.12+ (22 LTS), npm 10+, Python 3.11+. Setup detects Homebrew Python 3.12 or `RESQ_PYTHON`. No Docker, paid services, API keys, or system PostgreSQL installation needed.

```sh
npm ci
npm run setup
npm run dev
```

Open [localhost:5173](http://localhost:5173). Setup creates an ignored `.env` with a random local database password and an isolated Python environment. Existing configuration and database data are preserved. The development command runs PostgreSQL, applies checked-in migrations, and starts all three apps. Ctrl+C stops the managed services. Logs appear in the terminal. Port conflicts fail early.

| Component    | Address                      | Purpose                                     |
| ------------ | ---------------------------- | ------------------------------------------- |
| React / Vite | http://localhost:5173        | Product website and four protected portals  |
| Express      | http://127.0.0.1:4000/health | Process liveness                            |
| Readiness    | http://127.0.0.1:4000/ready  | Real PostgreSQL query + intelligence health |
| FastAPI      | http://127.0.0.1:8000/health | Intelligence scaffold liveness              |
| PostgreSQL   | 127.0.0.1:5432               | Project-local persistent database           |

All listeners bind to loopback. The intelligence service implements health only. Accounts and four role-specific portals are available. The bundled response network uses clearly identified sample resources and does not contact emergency services. Advanced medical processing, maps and video calls are not implemented. There is no Judge Evidence Console.

## Verify

```sh
npm run build
npm run typecheck
npm run lint
npm run format:check
npm test
# With npm run dev running in another terminal:
npm run verify:live
npm run db:check
npm run test:auth
npm run test:workflow
```

Database check writes a unique foundation marker, disconnects, reconnects, reads it and removes only that marker. Health is independent of dependency failures; readiness returns HTTP 503 when a dependency is unavailable and never exposes connection strings.

## Structure

- `apps/web`: React, Vite, TypeScript, Tailwind 4, editable shadcn-style Button and component configuration.
- `apps/api`: Express 5, secure account sessions, scoped emergency APIs, transactional dispatch and Socket.IO.
- `packages/shared`: Zod contracts shared by the browser and API.
- `services/intelligence`: FastAPI health scaffold with pytest.
- `prisma`: PostgreSQL account and emergency schema, migrations and allocation constraints.
- `scripts`: macOS-compatible setup, service supervisor, database and live checks.
- `docs`: verification results, blueprint availability and phase gates.

## PostgreSQL options

Default: `embedded-postgres` starts a real PostgreSQL 17 process using platform binaries installed within this project. The package wrapper has a beta version tag; it is a development convenience, not a production deployment choice. Data lives in ignored `.local/postgres`. Never remove it to fix startup without deciding whether you need its contents. Credentials live only in ignored `.env`; changing the password in `.env` does not rotate an existing database role.

To use an existing PostgreSQL server, set `LOCAL_DATABASE=0` and supply your own `DATABASE_URL` in `.env`. Create a dedicated local database and role first, then run `npm run db:migrate`. Do not use a production database. API connectivity is checked using Prisma. Optional Homebrew alternative:

```sh
brew install postgresql@17
brew services start postgresql@17
# Use psql interactively to create a dedicated role with a password and a database.
# Set DATABASE_URL locally; never paste credentials into source control.
```

When managing PostgreSQL yourself, `npm run dev` leaves its lifecycle to you. The supervisor still manages frontend, API and intelligence. Individual app commands need the root environment exported; the recommended combined command does that automatically.

## Development choices

Dependencies are locked in `package-lock.json`. Prisma 7.10.1 is pinned with the PostgreSQL driver adapter and root Prisma configuration. The `effect` override pins a security patch for Prisma’s configuration dependency. Shared TypeScript is consumed as source through Vite/tsx; build emits API artifacts for verification, and this repository currently provides development startup only. Vite's API proxy is a development convenience. Production hosting is not configured.

Python direct and transitive dependencies are pinned in `requirements.lock.txt` for the verified Python 3.12 environment. No secrets, personal data or synthetic portal accounts are checked in.

## Local role accounts

After startup, run `npm run demo:seed`. This preserves existing data while adding three synthetic Bengaluru hospitals (16 starting beds), one available crewed ambulance and one offline ambulance. The four generated synthetic credentials are saved privately to `.local/DEMO_ACCOUNTS.md`. Public signup always creates a citizen. Professional roles are never self-selected in the website. Run `npm run test:auth` against the local database to verify authentication and role boundaries.

## Emergency workflow

Citizen signup never grants a professional role. Sample professional accounts are provisioned by the local seed script; production organization onboarding remains a separate task.

Dispatch chooses the nearest eligible crewed ambulance and hospital bed within 50 km using straight-line distance. This is deterministic resource matching; it does not calculate traffic, clinical suitability or an arrival estimate. Assignment, bed reservation, response history and audit records commit in one serializable transaction. Conditional updates and database constraints prevent double-booking and negative capacity.

The ambulance progresses through accepted, en route, at scene, travelling to hospital and arrived. Hospital confirmation is required before transport. Hospital admission completes the emergency response, releases the ambulance and moves the reserved bed to occupied. Discharge/bed release is not implemented. A citizen may cancel an unassigned request. Each citizen can have up to three active requests.

Request ownership and professional assignment are checked on the server. Realtime delivery rechecks sessions and roles, including logout revocation. Request creation accepts a stable reference to prevent accidental duplicate submission. A disconnected browser can refresh from the stored database state.

To verify a whole journey across a complete service restart, start the services and seed the sample accounts, then:

```sh
npm run verify:journey -- --start
# Stop npm run dev with Ctrl+C, then start it again.
npm run verify:journey -- --finish
```

The check signs into all four sample roles without printing credentials, creates one clearly synthetic SOS, verifies its persisted assignment after restart, completes admission, and removes only its own request while returning its test bed. Finish a pending check before starting another. Do not run this against a real response network.

Health records, intelligent report processing, live maps/routing and video consultations are pending. The FastAPI service remains a health scaffold. See `docs/PHASE_2_REPORT.md` for actual verification and known limitations.
