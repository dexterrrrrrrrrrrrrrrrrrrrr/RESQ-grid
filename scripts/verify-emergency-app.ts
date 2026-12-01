import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { io, type Socket } from 'socket.io-client';
import { createDatabase } from '../apps/api/src/database.js';
import { distance } from '../apps/api/src/emergencies.js';
const origin = process.env.WEB_ORIGIN ?? 'http://localhost:5173';
const db = createDatabase();
const userIds: string[] = [];
let socket: Socket | undefined;
let incidentId: string | undefined;
const point = { latitude: 48.8566, longitude: 2.3522 };
const fixture = randomUUID().slice(0, 8);
function client(cookie: string) {
  return async (path: string, body?: unknown, expected = 200) => {
    const response = await fetch(`${origin}/api${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Cookie: cookie,
        Origin: origin,
        'Content-Type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(10000),
    });
    const data = await response.json();
    assert.equal(response.status, expected, data.message ?? path);
    return data;
  };
}
const cookies = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
async function staff(role: 'COMMAND' | 'AMBULANCE' | 'HOSPITAL') {
  const email = `app-${role}-${fixture}@verification.resq.test`;
  const password = randomBytes(24).toString('base64url');
  const response = await fetch(`${origin}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, name: 'Application verification' }),
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  userIds.push(data.user.id);
  await db.user.update({ where: { id: data.user.id }, data: { role } });
  const login = await fetch(`${origin}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200);
  const cookie = cookies(login);
  return { id: data.user.id, cookie, request: client(cookie) };
}
try {
  // Never allocate a real local resource while exercising the test incident.
  for (const resource of [
    ...(await db.ambulance.findMany()),
    ...(await db.hospital.findMany()),
  ])
    assert(
      distance(point, resource) > 50,
      'Verification location overlaps an existing response network; choose another isolated point before running.',
    );
  const command = await staff('COMMAND'),
    crew = await staff('AMBULANCE'),
    hospital = await staff('HOSPITAL');
  const registered = await crew.request('/network/vehicle', {
    label: `QA-APP-${fixture}`,
    status: 'AVAILABLE',
  });
  await crew.request('/telemetry', {
    ...point,
    accuracy: 15,
    timestamp: new Date().toISOString(),
  });
  const facility = await hospital.request(
    '/network/hospital',
    {
      name: `QA application ${fixture}`,
      address: 'Supplied verification site',
      ...point,
      specialties: ['GENERAL'],
    },
    201,
  );
  const resource = await db.hospitalResource.findFirstOrThrow({
    where: { hospitalId: facility.id },
  });
  await hospital.request(`/hospital/resources/${resource.id}/capacity`, {
    total: 1,
    expectedUpdatedAt: resource.updatedAt.toISOString(),
  });
  socket = io(origin, {
    path: '/api/socket.io',
    transports: ['websocket'],
    reconnection: false,
    extraHeaders: { Origin: origin, Cookie: command.cookie },
  });
  await new Promise<void>((resolve, reject) => {
    socket!.once('connect', resolve);
    socket!.once('connect_error', reject);
  });
  const events: string[] = [];
  socket.on('incident:changed', (event: { id: string }) =>
    events.push(event.id),
  );
  const guestResponse = await fetch(`${origin}/api/auth/sign-in/anonymous`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(guestResponse.status, 200);
  const guestData = await guestResponse.json();
  userIds.push(guestData.user.id);
  assert.equal(guestData.user.isAnonymous, true);
  const guest = client(cookies(guestResponse));
  const input = {
    requestKey: randomUUID(),
    description: 'QA application verification: no real assistance requested',
    location: 'Supplied QA coordinates',
    ...point,
  };
  const incident = await guest('/incidents', input, 201);
  incidentId = incident.id;
  assert.equal((await guest('/incidents', input, 201)).id, incidentId);
  const messageInput = {
    clientKey: randomUUID(),
    body: 'QA communication check: use the east entrance.',
  };
  const savedMessage = await guest(
    `/incidents/${incidentId}/messages`,
    messageInput,
    201,
  );
  assert.equal(
    (await guest(`/incidents/${incidentId}/messages`, messageInput, 201)).id,
    savedMessage.id,
  );
  assert(
    (await command.request(`/incidents/${incidentId}/messages`)).messages.some(
      (m: { id: string }) => m.id === savedMessage.id,
    ),
  );
  await crew.request(`/incidents/${incidentId}/messages`, undefined, 404);

  assert(
    (await command.request('/incidents')).some(
      (i: { id: string }) => i.id === incidentId,
    ),
  );
  const assignment = await command.request(
    `/incidents/${incidentId}/assign`,
    {},
  );
  assert.equal(assignment.ambulance.id, registered.id);
  assert.equal(assignment.hospital.id, facility.id);
  assert(
    (await crew.request('/incidents')).some(
      (i: { id: string }) => i.id === incidentId,
    ),
  );
  assert(
    (await hospital.request('/incidents')).some(
      (i: { id: string }) => i.id === incidentId,
    ),
  );

  assert(
    (await crew.request(`/incidents/${incidentId}/messages`)).messages.some(
      (m: { id: string }) => m.id === savedMessage.id,
    ),
  );
  const reply = await crew.request(
    `/incidents/${incidentId}/messages`,
    { clientKey: randomUUID(), body: 'QA crew reply: east entrance received.' },
    201,
  );
  assert(
    (await guest(`/incidents/${incidentId}/messages`)).messages.some(
      (m: { id: string }) => m.id === reply.id,
    ),
  );
  for (const status of ['ACCEPTED', 'EN_ROUTE', 'AT_SCENE'])
    await crew.request(`/incidents/${incidentId}/status`, { status });
  await hospital.request(`/incidents/${incidentId}/confirm`, {});
  await crew.request(`/incidents/${incidentId}/status`, {
    status: 'TO_HOSPITAL',
  });
  const handover = await crew.request(
    `/incidents/${incidentId}/handover-token`,
    {},
    201,
  );
  await crew.request(`/incidents/${incidentId}/status`, { status: 'ARRIVED' });
  await hospital.request('/hospital/handover/receive', { code: handover.code });
  await hospital.request(`/incidents/${incidentId}/status`, {
    status: 'COMPLETED',
  });
  await hospital.request(`/hospital/patients/${incidentId}/discharge`, {});
  const final = await guest(`/incidents/${incidentId}`);
  assert.equal(final.status, 'COMPLETED');
  assert(
    final.history.some((e: { note: string }) =>
      e.note.includes('secure QR handover'),
    ),
  );
  const bed = await db.hospitalResource.findUniqueOrThrow({
    where: { id: resource.id },
  });
  assert.deepEqual([bed.available, bed.reserved, bed.occupied], [1, 0, 0]);
  assert.equal(
    (await db.ambulance.findUniqueOrThrow({ where: { id: registered.id } }))
      .status,
    'AVAILABLE',
  );
  assert(
    events.includes(incidentId),
    'Command did not receive a live incident update',
  );
  const manifest = await (await fetch(`${origin}/manifest.webmanifest`)).json();
  assert.equal(manifest.start_url, '/sos');
  assert.equal(manifest.display, 'standalone');
  for (const icon of manifest.icons)
    assert.equal((await fetch(`${origin}${icon.src}`)).status, 200);
  console.log(
    'PASS: real website proxy guest SOS, duplicate retry, command live notification, crew and hospital visibility, fresh supplied telemetry, dispatch, scoped persistent citizen/crew messages and duplicate retry, hospital confirmation, secure QR handover, admission, discharge, bed restoration, crew release, guest tracking and app manifest/icons. Physical device GPS, speech and video were not simulated or claimed.',
  );
} finally {
  socket?.disconnect();
  if (incidentId)
    await db.emergencyIncident.deleteMany({
      where: { id: incidentId, patient: { userId: { in: userIds } } },
    });
  await db.patient.deleteMany({ where: { userId: { in: userIds } } });
  await db.ambulance.deleteMany({ where: { crewId: { in: userIds } } });
  await db.hospital.deleteMany({ where: { staffUserId: { in: userIds } } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await db.$disconnect();
}
