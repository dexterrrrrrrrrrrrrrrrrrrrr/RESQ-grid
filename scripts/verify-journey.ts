import 'dotenv/config';
import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { createDatabase } from '../apps/api/src/database.js';
import { IncidentSchema } from '@resq/shared';

const origin = process.env.WEB_ORIGIN ?? 'http://localhost:5173';
const accounts: { role: string; email: string; password: string }[] =
  JSON.parse(readFileSync('.local/demo-accounts.json', 'utf8'));
const file = '.local/journey-verification.json';
async function client(role: string) {
  const account = accounts.find((a) => a.role === role);
  assert(account, 'Run npm run demo:seed first.');
  const response = await fetch(`${origin}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: account.email, password: account.password }),
  });
  assert.equal(response.status, 200, `Cannot sign in to ${role}`);
  const cookie = response.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
  return async (path: string, body?: unknown) => {
    const result = await fetch(`${origin}/api${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Cookie: cookie,
        Origin: origin,
        'Content-Type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = await result.json();
    assert.equal(
      result.status,
      path === '/incidents' && body !== undefined ? 201 : 200,
      data.message ?? `Request failed: ${path}`,
    );
    return data;
  };
}
if (process.argv.includes('--start')) {
  assert(
    !existsSync(file),
    'A journey check is pending. Finish it before starting another.',
  );
  const citizen = await client('CITIZEN');
  const command = await client('COMMAND');
  const requestKey = randomUUID();
  const incident = IncidentSchema.parse(
    await citizen('/incidents', {
      requestKey,
      description: 'Synthetic restart verification request',
      location: 'Central Bengaluru · verification only',
      latitude: 12.9716,
      longitude: 77.5946,
    }),
  );
  writeFileSync(file, JSON.stringify({ id: incident.id, requestKey }) + '\n', {
    mode: 0o600,
  });
  const assigned = IncidentSchema.parse(
    await command(`/incidents/${incident.id}/assign`, {}),
  );
  assert.equal(assigned.status, 'ASSIGNED');
  assert.equal(assigned.history.length, 2);
  console.log(
    'Synthetic SOS saved and assigned through the running website API. Restart the services, then run npm run verify:journey -- --finish.',
  );
} else if (process.argv.includes('--finish')) {
  const stored: { id: string; requestKey: string } = JSON.parse(
    readFileSync(file, 'utf8'),
  );
  const citizen = await client('CITIZEN');
  const crew = await client('AMBULANCE');
  const hospital = await client('HOSPITAL');
  const restored = IncidentSchema.parse(
    await citizen(`/incidents/${stored.id}`),
  );
  assert.equal(restored.status, 'ASSIGNED');
  assert.equal(restored.history.length, 2);
  for (const status of ['ACCEPTED', 'EN_ROUTE', 'AT_SCENE'])
    await crew(`/incidents/${stored.id}/status`, { status });
  await hospital(`/incidents/${stored.id}/confirm`, {});
  for (const status of ['TO_HOSPITAL', 'ARRIVED'])
    await crew(`/incidents/${stored.id}/status`, { status });
  const completed = IncidentSchema.parse(
    await hospital(`/incidents/${stored.id}/status`, { status: 'COMPLETED' }),
  );
  assert.equal(completed.status, 'COMPLETED');
  assert.equal(completed.history.length, 9);
  assert.equal(completed.hospital?.confirmation, 'ADMITTED');
  const db = createDatabase();
  try {
    await db.$transaction(async (tx) => {
      const row = await tx.emergencyIncident.findUniqueOrThrow({
        where: { id: stored.id },
        include: { reservation: true, assignment: true },
      });
      assert.equal(row.requestKey, stored.requestKey);
      assert.equal(row.status, 'COMPLETED');
      assert(row.assignment?.releasedAt);
      assert(row.reservation);
      const resource = await tx.hospitalResource.findUniqueOrThrow({
        where: { id: row.reservation.resourceId },
      });
      assert(resource.occupied >= 1);
      assert.equal(
        resource.available + resource.reserved + resource.occupied,
        resource.total,
      );
      await tx.emergencyIncident.delete({ where: { id: stored.id } });
      await tx.hospitalResource.update({
        where: { id: resource.id },
        data: { available: { increment: 1 }, occupied: { decrement: 1 } },
      });
    });
    unlinkSync(file);
  } finally {
    await db.$disconnect();
  }
  console.log(
    'Verified restart persistence and the four-role journey through the live proxy, including nine timeline events and bed admission. Removed only this synthetic request and returned its bed.',
  );
} else {
  console.log(
    'Use --start before a restart and --finish afterwards. Requires running services and npm run demo:seed.',
  );
}
