# Product architecture

This document explains the application structure. It records documentation work,
not the dates on which the underlying features were originally developed.

## Request path

1. React, Vite and TypeScript present citizen, command, ambulance and hospital workspaces.
2. The frontend sends requests through the `/api` proxy to Express.
3. Better Auth identifies the session. Route handlers check roles, record ownership and shared Zod contracts.
4. Prisma reads or writes PostgreSQL. Response transitions and bed reservations use transactions to preserve allocation consistency.
5. Socket.IO notifies authorized clients of changes. Clients refresh server state; polling and reconnect refreshes provide recovery when live notifications are missed.

A successful notification is not proof that a browser has received it. Likewise,
a recent workspace refresh does not establish that GPS or bed information is fresh.

## Supporting services

- FastAPI runs OR-Tools allocation and NetworkX eligibility analysis. Command staff review dispatch recommendations before applying them.
- Ollama serves local Nemotron and translation models. Drafting and report explanations do not autonomously dispatch teams or diagnose patients.
- Leaflet displays OpenStreetMap tiles. Nominatim supplies explicit place searches; OSRM supplies road routes and non-traffic estimates.
- WebRTC carries crew-hospital audio and video. Socket.IO carries authorization-controlled signaling, including offers, answers and ICE candidates. Media does not travel through Socket.IO. A TURN relay can be required when a direct connection fails.
- Opt-in IndexedDB storage supports selected offline workflows. Dispatch, bed changes and other operations requiring live validation remain server-authoritative.

## Data and deployment boundaries

PostgreSQL is the application's durable source of truth. Browser caches and
optional integrations do not replace it. The local supervisor starts the database,
web app, API and Python service. Phone access requires a reachable secure origin;
`localhost` on a phone refers to that phone, not the development computer.

Readiness endpoints establish only the dependencies they actually check. They do
not prove a working physical GPS fix, camera scan or cross-network video call.

## Code entry points

- `apps/web`: user interfaces, browser capabilities and local continuity.
- `apps/api`: sessions, scoped routes, response workflow and live signaling.
- `packages/shared`: runtime validation and shared TypeScript contracts.
- `prisma`: durable data model, migrations and database constraints.
- `services/intelligence`: optimization service.
- `scripts`: local setup, supervision and verification utilities.
