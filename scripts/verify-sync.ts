import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { io, type Socket } from 'socket.io-client';
import { createDatabase } from '../apps/api/src/database.js';
const origin = process.env.WEB_ORIGIN ?? 'http://localhost:5173';
const db = createDatabase();
const ids: string[] = [];
let socket: Socket | undefined;
async function account(role: 'COMMAND' | 'AMBULANCE') {
  const email = `sync-${randomUUID()}@verification.resq.test`;
  const password = randomBytes(24).toString('base64url');
  const signup = await fetch(`${origin}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, name: 'Sync verification' }),
  });
  assert.equal(signup.status, 200);
  const { user } = await signup.json();
  ids.push(user.id);
  await db.user.update({ where: { id: user.id }, data: { role } });
  const login = await fetch(`${origin}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
  return {
    id: user.id,
    cookie,
    async request(path: string, body?: unknown) {
      const response = await fetch(`${origin}/api${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          Cookie: cookie,
          Origin: origin,
          'Content-Type': 'application/json',
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(8000),
      });
      const data = await response.json();
      assert.equal(response.status, 200, data.message ?? path);
      return data;
    },
  };
}
try {
  const command = await account('COMMAND');
  const crew = await account('AMBULANCE');
  socket = io(origin, {
    path: '/api/socket.io',
    transports: ['websocket'],
    reconnection: false,
    extraHeaders: { Cookie: command.cookie, Origin: origin },
  });
  await new Promise<void>((resolve, reject) => {
    socket!.once('connect', resolve);
    socket!.once('connect_error', reject);
  });
  const changed = () =>
    new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error('No resource update through live proxy')),
        3000,
      );
      socket!.once('network:changed', () => {
        clearTimeout(timeout);
        resolve();
      });
    });
  let update = changed();
  await crew.request('/network/vehicle', {
    label: `QA-${randomUUID().slice(0, 8)}`,
    status: 'AVAILABLE',
  });
  await update;
  update = changed();
  const fix = {
    latitude: 48.8566,
    longitude: 2.3522,
    accuracy: 15,
    timestamp: new Date().toISOString(),
  };
  await crew.request('/telemetry', fix);
  await update;
  const vehicle = await db.ambulance.findUniqueOrThrow({
    where: { crewId: crew.id },
  });
  const network = await command.request('/network');
  const visible = network.ambulances.find(
    (v: { id: string }) => v.id === vehicle.id,
  );
  assert(visible, 'Registered crew missing from command network');
  assert.equal(visible.latitude, fix.latitude);
  assert.equal(visible.longitude, fix.longitude);
  assert.equal(visible.sharing, true);
  assert(visible.locationAt);
  console.log(
    'PASS: crew registration and GPS telemetry persisted and triggered immediate authenticated command updates through the running website proxy. Only supplied verification coordinates were used.',
  );
} finally {
  socket?.disconnect();
  await db.ambulance.deleteMany({ where: { crewId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
}
