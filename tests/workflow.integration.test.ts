import 'dotenv/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { io as connect, type Socket } from 'socket.io-client';
import { createDatabase } from '../apps/api/src/database.js';
import { createAuth } from '../apps/api/src/auth.js';
import { createApp } from '../apps/api/src/app.js';
import { createEmergencyRouter } from '../apps/api/src/emergencies.js';
import { attachRealtime } from '../apps/api/src/realtime.js';
import type { Role } from '../packages/shared/src/index.js';

describe.skipIf(process.env.RUN_DB_TESTS !== '1')(
  'Connected emergency response',
  () => {
    const db = createDatabase();
    const origin = 'http://localhost:5173';
    const auth = createAuth(db, process.env.BETTER_AUTH_SECRET!, origin);
    const events = {
      network: async () => {},
      publish: async (_id: string) => {
        void _id;
      },
    };
    const app = createApp(
      { checkDatabase: async () => {}, checkIntelligence: async () => {} },
      origin,
      auth,
      createEmergencyRouter(
        db,
        auth,
        (id) => events.publish(id),
        true,
        () => events.network(),
      ),
    );
    const server = createServer(app);
    const realtime = attachRealtime(server, auth, db, origin);
    events.publish = realtime.publish;
    events.network = realtime.publishNetwork;
    const fixture = randomUUID();
    const users: Record<
      string,
      { id: string; cookie: string; password: string }
    > = {};
    const sockets: Socket[] = [];
    const agents: Record<string, ReturnType<typeof request.agent>> = {};
    let resourceId: string;
    let hospitalId: string;
    let ambulanceId: string;
    let address: string;
    const ids: string[] = [];
    beforeAll(async () => {
      for (const [key, role] of Object.entries({
        citizen: 'CITIZEN',
        other: 'CITIZEN',
        crew: 'AMBULANCE',
        hospital: 'HOSPITAL',
        command: 'COMMAND',
      })) {
        const email = `${key}-${fixture}@workflow.resq.test`;
        const password = randomBytes(24).toString('base64url');
        const result = await auth.api.signUpEmail({
          body: { name: `Workflow ${key}`, email, password },
        });
        users[key] = { id: result.user.id, cookie: '', password };
        await db.user.update({
          where: { id: result.user.id },
          data: { role: role as Role },
        });
        const agent = request.agent(app);
        const login = await agent
          .post('/api/auth/sign-in/email')
          .set('Origin', origin)
          .send({ email, password });
        expect(login.status).toBe(200);
        users[key].cookie = login.headers['set-cookie']
          .map((c: string) => c.split(';')[0])
          .join('; ');
        agents[key] = agent;
      }
      const hospital = await db.hospital.create({
        data: {
          name: `Test ${fixture}`,
          address: 'Synthetic test site',
          latitude: 48.8566,
          longitude: 2.3522,
          staffUserId: users.hospital.id,
          resources: { create: { total: 5, available: 5 } },
        },
        include: { resources: true },
      });
      hospitalId = hospital.id;
      resourceId = hospital.resources[0].id;
      const ambulance = await db.ambulance.create({
        data: {
          label: `TEST-${fixture}`,
          latitude: 48.8566,
          longitude: 2.3522,
          crewId: users.crew.id,
        },
      });
      ambulanceId = ambulance.id;
      await new Promise<void>((resolve) =>
        server.listen(0, '127.0.0.1', resolve),
      );
      const bound = server.address();
      if (!bound || typeof bound === 'string')
        throw new Error('Missing test listener');
      address = `http://127.0.0.1:${bound.port}`;
    }, 30000);
    afterAll(async () => {
      for (const socket of sockets) socket.disconnect();
      await new Promise<void>((resolve) => realtime.io.close(() => resolve()));
      await db.emergencyIncident.deleteMany({
        where: {
          patient: { userId: { in: Object.values(users).map((u) => u.id) } },
        },
      });
      await db.patient.deleteMany({
        where: { userId: { in: Object.values(users).map((u) => u.id) } },
      });
      if (ambulanceId)
        await db.ambulance.delete({ where: { id: ambulanceId } });
      if (hospitalId) await db.hospital.delete({ where: { id: hospitalId } });
      await db.accessInvite.deleteMany({
        where: { createdBy: users.command.id },
      });
      await db.planningRun.deleteMany({
        where: { actorId: { in: Object.values(users).map((u) => u.id) } },
      });
      await db.user.deleteMany({
        where: { id: { in: Object.values(users).map((u) => u.id) } },
      });
      await db.$disconnect();
    });
    const payload = (key = randomUUID()) => ({
      requestKey: key,
      description: 'Synthetic emergency for verification',
      location: 'Synthetic Paris test site',
      latitude: 48.8566,
      longitude: 2.3522,
    });
    const post = (who: string, path: string, body = {}) =>
      agents[who].post(path).set('Origin', origin).send(body);
    async function create() {
      const response = await post('citizen', '/incidents', payload());
      expect(response.status).toBe(201);
      ids.push(response.body.id);
      return response.body.id as string;
    }
    async function advance(id: string, status: string, who = 'crew') {
      const response = await post(who, `/incidents/${id}/status`, { status });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(response.body.status).toBe(status);
      return response.body;
    }
    async function finish(id: string) {
      for (const status of ['ACCEPTED', 'EN_ROUTE', 'AT_SCENE'])
        await advance(id, status);
      expect((await post('hospital', `/incidents/${id}/confirm`)).status).toBe(
        200,
      );
      for (const status of ['TO_HOSPITAL', 'ARRIVED'])
        await advance(id, status);
      return advance(id, 'COMPLETED', 'hospital');
    }
    it('enforces authentication, role permissions, ownership and shared validation', async () => {
      expect((await request(app).get('/incidents')).status).toBe(401);
      expect((await post('command', '/incidents', payload())).status).toBe(403);
      expect(
        (await post('citizen', '/incidents', { ...payload(), latitude: 100 }))
          .status,
      ).toBe(400);
      expect(
        (
          await agents.citizen
            .post('/incidents')
            .set('Origin', 'https://untrusted.example')
            .send(payload())
        ).status,
      ).toBe(403);
      const id = await create();
      expect((await agents.other.get(`/incidents/${id}`)).status).toBe(404);
      expect((await agents.crew.get(`/incidents/${id}`)).status).toBe(404);
      expect((await agents.other.get('/incidents')).body).toEqual([]);
      expect((await agents.citizen.get('/network')).status).toBe(403);
      expect((await post('citizen', `/incidents/${id}/assign`)).status).toBe(
        403,
      );
      expect(
        (
          await post('citizen', `/incidents/${id}/status`, {
            status: 'INVALID',
          })
        ).status,
      ).toBe(400);
      await advance(id, 'CANCELLED', 'citizen');
    });
    it('makes repeated submission idempotent and rejects reusing another citizen reference', async () => {
      const body = payload();
      const first = await post('citizen', '/incidents', body);
      ids.push(first.body.id);
      const repeat = await post('citizen', '/incidents', body);
      expect(first.status).toBe(201);
      expect(repeat.body.id).toBe(first.body.id);
      expect(repeat.body.history).toHaveLength(1);
      expect((await post('other', '/incidents', body)).status).toBe(409);
      await advance(first.body.id, 'CANCELLED', 'citizen');
    });
    it('completes all four roles with confirmed admission, a durable timeline and consistent capacity', async () => {
      const id = await create();
      const assignment = await post('command', `/incidents/${id}/assign`);
      expect(assignment.status).toBe(200);
      expect(assignment.body.ambulance.id).toBe(ambulanceId);
      expect(assignment.body.hospital.id).toBe(hospitalId);
      expect(
        (await agents.crew.get('/incidents')).body.map(
          (i: { id: string }) => i.id,
        ),
      ).toContain(id);
      expect(
        (await agents.hospital.get('/incidents')).body.map(
          (i: { id: string }) => i.id,
        ),
      ).toContain(id);
      expect(
        (
          await post('citizen', `/incidents/${id}/status`, {
            status: 'CANCELLED',
          })
        ).status,
      ).toBe(409);
      expect(
        (await post('crew', `/incidents/${id}/status`, { status: 'AT_SCENE' }))
          .status,
      ).toBe(409);
      for (const status of ['ACCEPTED', 'EN_ROUTE', 'AT_SCENE'])
        await advance(id, status);
      expect(
        (
          await post('crew', `/incidents/${id}/status`, {
            status: 'TO_HOSPITAL',
          })
        ).status,
      ).toBe(409);
      expect((await post('hospital', `/incidents/${id}/confirm`)).status).toBe(
        200,
      );
      expect((await post('hospital', `/incidents/${id}/confirm`)).status).toBe(
        409,
      );
      await advance(id, 'TO_HOSPITAL');
      await advance(id, 'ARRIVED');
      const completed = await advance(id, 'COMPLETED', 'hospital');
      expect(completed.history).toHaveLength(9);
      expect(completed.hospital.confirmation).toBe('ADMITTED');
      expect(await db.auditEvent.count({ where: { incidentId: id } })).toBe(9);
      expect(
        (await db.ambulance.findUniqueOrThrow({ where: { id: ambulanceId } }))
          .status,
      ).toBe('AVAILABLE');
      const resource = await db.hospitalResource.findUniqueOrThrow({
        where: { id: resourceId },
      });
      expect([
        resource.available,
        resource.reserved,
        resource.occupied,
      ]).toEqual([4, 0, 1]);
      expect(
        (
          await db.ambulanceAssignment.findUniqueOrThrow({
            where: { incidentId: id },
          })
        ).releasedAt,
      ).not.toBeNull();
      const reconnected = createDatabase();
      try {
        expect(
          (
            await reconnected.emergencyIncident.findUniqueOrThrow({
              where: { id },
            })
          ).status,
        ).toBe('COMPLETED');
      } finally {
        await reconnected.$disconnect();
      }
    });
    it('reserves only once when two commands assign the same request concurrently', async () => {
      const id = await create();
      const results = await Promise.all([
        post('command', `/incidents/${id}/assign`),
        post('command', `/incidents/${id}/assign`),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(
        await db.ambulanceAssignment.count({ where: { incidentId: id } }),
      ).toBe(1);
      expect(
        await db.hospitalReservation.count({ where: { incidentId: id } }),
      ).toBe(1);
      await finish(id);
    });
    it('does not double-book one ambulance across simultaneous requests', async () => {
      const a = await create();
      const b = await create();
      const results = await Promise.all([
        post('command', `/incidents/${a}/assign`),
        post('command', `/incidents/${b}/assign`),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(
        await db.ambulanceAssignment.count({
          where: { ambulanceId, releasedAt: null },
        }),
      ).toBe(1);
      const winner = results[0].status === 200 ? a : b;
      await finish(winner);
      await advance(winner === a ? b : a, 'CANCELLED', 'citizen');
    });
    it('rolls back a failed allocation when no bed is available', async () => {
      const before = await db.hospitalResource.findUniqueOrThrow({
        where: { id: resourceId },
      });
      await db.hospitalResource.update({
        where: { id: resourceId },
        data: { available: 0, occupied: before.total },
      });
      try {
        const id = await create();
        expect((await post('command', `/incidents/${id}/assign`)).status).toBe(
          409,
        );
        expect(
          (await db.emergencyIncident.findUniqueOrThrow({ where: { id } }))
            .status,
        ).toBe('REQUESTED');
        expect(
          (await db.ambulance.findUniqueOrThrow({ where: { id: ambulanceId } }))
            .status,
        ).toBe('AVAILABLE');
        expect(
          await db.hospitalReservation.count({ where: { incidentId: id } }),
        ).toBe(0);
        await advance(id, 'CANCELLED', 'citizen');
      } finally {
        await db.hospitalResource.update({
          where: { id: resourceId },
          data: { available: before.available, occupied: before.occupied },
        });
      }
    });
    it('accepts same-origin browser polling without Origin and rejects unrelated referrers', async () => {
      const rejected = await fetch(
        `${address}/socket.io/?EIO=4&transport=polling`,
        {
          headers: {
            Referer: 'https://untrusted.example/',
            Cookie: users.command.cookie,
          },
        },
      );
      expect(rejected.status).toBe(403);
      const socket = connect(address, {
        transports: ['polling'],
        reconnection: false,
        extraHeaders: {
          Referer: `${origin}/command`,
          Cookie: users.command.cookie,
        },
      });
      sockets.push(socket);
      await new Promise<void>((resolve, reject) => {
        socket.once('connect', resolve);
        socket.once('connect_error', reject);
      });
      expect(socket.connected).toBe(true);
      socket.disconnect();
    }, 10000);
    it('pushes successful resource changes immediately to signed-in teams', async () => {
      const command = await socketFor('command');
      await new Promise<void>((resolve, reject) => {
        command.once('connect', () => resolve());
        command.once('connect_error', reject);
      });
      const received = new Promise<void>((resolve) =>
        command.once('network:changed', () => resolve()),
      );
      const response = await post('crew', '/network/vehicle', {
        label: `LIVE-${fixture.slice(0, 20)}`,
        status: 'AVAILABLE',
      });
      expect(response.status).toBe(200);
      await Promise.race([
        received,
        new Promise((_, reject) =>
          setTimeout(
            () => reject(new Error('Resource update did not reach command')),
            2000,
          ),
        ),
      ]);
      command.disconnect();
      expect(
        (
          await request(app)
            .post('/sos/assist')
            .set('Origin', origin)
            .send({ transcript: 'I need help', hasLocation: false })
        ).status,
      ).toBe(401);
      expect(
        (
          await post('crew', '/sos/assist', {
            transcript: 'I need help',
            hasLocation: false,
          })
        ).status,
      ).toBe(403);
    });
    it('keeps request messages scoped, persistent and idempotent across assignment and closure', async () => {
      const id = await create();
      const path = `/incidents/${id}/messages`;
      const get = (who: string) => agents[who].get(path);
      const input = {
        clientKey: randomUUID(),
        body: 'Use the east entrance. QA message only.',
      };
      expect((await request(app).get(path)).status).toBe(401);
      expect((await get('other')).status).toBe(404);
      expect((await get('crew')).status).toBe(404);
      expect((await get('hospital')).status).toBe(404);
      expect((await post('other', path, input)).status).toBe(404);
      expect(
        (await post('citizen', path, { ...input, senderRole: 'COMMAND' }))
          .status,
      ).toBe(400);
      expect(
        (await post('citizen', path, { ...input, body: ' ' })).status,
      ).toBe(400);
      expect(
        (await post('citizen', path, { ...input, body: 'x'.repeat(1001) }))
          .status,
      ).toBe(400);
      const [first, retry] = await Promise.all([
        post('citizen', path, input),
        post('citizen', path, input),
      ]);
      expect(first.status).toBe(201);
      expect(retry.status).toBe(201);
      expect(first.body.id).toBe(retry.body.id);
      expect(first.body.senderRole).toBe('CITIZEN');
      expect(first.body.senderId).toBeUndefined();
      expect(first.body.clientKey).toBeUndefined();
      expect(
        (await post('citizen', path, { ...input, body: 'Changed text' }))
          .status,
      ).toBe(409);
      expect((await get('command')).body.messages).toHaveLength(1);
      expect((await post('command', `/incidents/${id}/assign`)).status).toBe(
        200,
      );
      expect((await get('crew')).body.messages[0].body).toBe(input.body);
      expect((await get('hospital')).body.messages[0].id).toBe(first.body.id);
      const reply = await post('crew', path, {
        clientKey: randomUUID(),
        body: 'East entrance received. QA reply.',
      });
      expect(reply.status).toBe(201);
      expect(reply.body.senderRole).toBe('AMBULANCE');
      expect(
        (await get('citizen')).body.messages.map((m: { id: string }) => m.id),
      ).toContain(reply.body.id);
      expect((await get('other')).status).toBe(404);
      await finish(id);
      expect(
        (
          await post('citizen', path, {
            clientKey: randomUUID(),
            body: 'Late message',
          })
        ).status,
      ).toBe(409);
      expect((await post('citizen', path, input)).body.id).toBe(first.body.id);
      expect((await get('hospital')).body.messages).toHaveLength(2);
      expect(
        (await post('hospital', `/hospital/patients/${id}/discharge`)).status,
      ).toBe(200);
    });
    it('persists explicit acknowledgements with identity, authorization and safe retries', async () => {
      const id = await create();
      const path = `/incidents/${id}/messages`;
      const sent = await post('citizen', path, {
        clientKey: randomUUID(),
        body: 'QA: please confirm this access instruction.',
      });
      expect(sent.status).toBe(201);
      expect(sent.body.isOwn).toBe(true);
      expect(sent.body.acknowledgements).toEqual([]);
      const ack = `${path}/${sent.body.id}/acknowledge`;
      expect(
        (await request(app).post(ack).set('Origin', origin).send({})).status,
      ).toBe(401);
      expect((await post('citizen', ack)).status).toBe(409);
      expect((await post('other', ack)).status).toBe(404);
      expect((await post('crew', ack)).status).toBe(404);
      expect((await post('hospital', ack)).status).toBe(404);
      expect(
        (await post('command', ack, { name: 'forged', role: 'HOSPITAL' }))
          .status,
      ).toBe(400);
      expect(
        (await agents.command.get(path)).body.messages[0].acknowledgements,
      ).toEqual([]);
      const [first, retry] = await Promise.all([
        post('command', ack),
        post('command', ack),
      ]);
      expect(first.status).toBe(200);
      expect(retry.status).toBe(200);
      expect(retry.body.acknowledgements).toEqual(first.body.acknowledgements);
      expect(first.body.acknowledgedByMe).toBe(true);
      expect(first.body.isOwn).toBe(false);
      expect(first.body.acknowledgements).toEqual([
        { name: 'Workflow command', role: 'COMMAND', at: expect.any(String) },
      ]);
      expect(first.body.acknowledgements[0].userId).toBeUndefined();
      const citizenView = (await agents.citizen.get(path)).body.messages[0];
      expect(citizenView.acknowledgedByMe).toBe(false);
      expect(citizenView.acknowledgements).toEqual(first.body.acknowledgements);
      expect((await post('command', `/incidents/${id}/assign`)).status).toBe(
        200,
      );
      expect((await post('crew', ack)).status).toBe(200);
      const otherId = await create();
      expect(
        (
          await post(
            'command',
            `/incidents/${otherId}/messages/${sent.body.id}/acknowledge`,
          )
        ).status,
      ).toBe(404);
      await post('citizen', `/incidents/${otherId}/status`, {
        status: 'CANCELLED',
        expectedStatus: 'REQUESTED',
        mutationKey: randomUUID(),
      });
      await finish(id);
      expect((await post('hospital', ack)).status).toBe(409);
      expect((await post('crew', ack)).status).toBe(200);
      const final = (await agents.citizen.get(path)).body.messages[0];
      expect(final.acknowledgements).toHaveLength(2);
      expect(
        await db.messageAcknowledgement.count({
          where: { messageId: sent.body.id },
        }),
      ).toBe(2);
      expect(
        (await post('hospital', `/hospital/patients/${id}/discharge`)).status,
      ).toBe(200);
    });
    it('paginates older messages without leaking other requests and limits repeated sends', async () => {
      const id = await create(),
        other = await create();
      const created = await db.incidentMessage.createMany({
        data: Array.from({ length: 51 }, (_, i) => ({
          incidentId: id,
          senderId: users.command.id,
          senderName: 'QA command',
          senderRole: 'COMMAND' as const,
          clientKey: randomUUID(),
          body: `QA message ${i}`,
          createdAt: new Date(Date.now() - 120000 + i),
        })),
      });
      expect(created.count).toBe(51);
      const path = `/incidents/${id}/messages`;
      const page = await agents.citizen.get(path);
      expect(page.body.messages).toHaveLength(50);
      expect(page.body.nextBefore).toBeTruthy();
      const older = await agents.citizen.get(
        `${path}?before=${page.body.nextBefore}`,
      );
      expect(older.body.messages).toHaveLength(1);
      expect(older.body.nextBefore).toBeNull();
      expect(older.body.messages[0].body).toBe('QA message 0');
      expect(
        (
          await agents.citizen.get(
            `/incidents/${other}/messages?before=${page.body.nextBefore}`,
          )
        ).status,
      ).toBe(400);
      const recent = Array.from({ length: 20 }, () => ({
        incidentId: id,
        senderId: users.citizen.id,
        senderName: 'QA citizen',
        senderRole: 'CITIZEN' as const,
        clientKey: randomUUID(),
        body: 'QA rate-limit fixture',
      }));
      await db.incidentMessage.createMany({ data: recent });
      expect(
        (
          await post('citizen', path, {
            clientKey: randomUUID(),
            body: 'One more',
          })
        ).status,
      ).toBe(429);
      expect(
        (
          await post('citizen', path, {
            clientKey: recent[0].clientKey,
            body: recent[0].body,
          })
        ).status,
      ).toBe(201);
      for (const incidentId of [id, other])
        await advance(incidentId, 'CANCELLED', 'citizen');
    });
    it('makes an explicitly registered vehicle live even when the account previously had a sample vehicle', async () => {
      await db.ambulance.update({
        where: { id: ambulanceId },
        data: { synthetic: true },
      });
      const liveApp = createApp(
        { checkDatabase: async () => {}, checkIntelligence: async () => {} },
        origin,
        auth,
        createEmergencyRouter(db, auth, (id) => events.publish(id)),
      );
      const before = await request(liveApp)
        .get('/network')
        .set('Cookie', users.crew.cookie);
      expect(before.body.ambulances).toHaveLength(0);
      const registered = await post('crew', '/network/vehicle', {
        label: `TEST-${fixture.slice(0, 20)}`,
        status: 'AVAILABLE',
      });
      expect(registered.status).toBe(200);
      const after = await request(liveApp)
        .get('/network')
        .set('Cookie', users.crew.cookie);
      expect(after.body.ambulances.map((a: { id: string }) => a.id)).toContain(
        ambulanceId,
      );
      expect(
        (await db.ambulance.findUniqueOrThrow({ where: { id: ambulanceId } }))
          .synthetic,
      ).toBe(false);
    });
    it('live dispatch rejects missing GPS and accepts only current owner telemetry', async () => {
      const realApp = createApp(
        { checkDatabase: async () => {}, checkIntelligence: async () => {} },
        origin,
        auth,
        createEmergencyRouter(db, auth, (id) => events.publish(id)),
      );
      const id = await create();
      const assign = () =>
        request(realApp)
          .post(`/incidents/${id}/assign`)
          .set('Origin', origin)
          .set('Cookie', users.command.cookie)
          .send({});
      expect((await assign()).status).toBe(409);
      const gps = {
        latitude: 48.8566,
        longitude: 2.3522,
        accuracy: 15,
        timestamp: new Date().toISOString(),
      };
      expect((await post('citizen', '/telemetry', gps)).status).toBe(403);
      expect(
        (
          await post('crew', '/telemetry', {
            ...gps,
            timestamp: new Date(Date.now() - 120000).toISOString(),
          })
        ).status,
      ).toBe(400);
      expect((await post('crew', '/telemetry', gps)).status).toBe(200);
      expect((await post('crew', '/telemetry', gps)).status).toBe(409);
      const preview = await request(realApp)
        .post('/dispatch/preview')
        .set('Origin', origin)
        .set('Cookie', users.command.cookie)
        .send({});
      expect(preview.status, JSON.stringify(preview.body)).toBe(200);
      expect(
        preview.body.assignments.some(
          (a: { incidentId: string }) => a.incidentId === id,
        ),
      ).toBe(true);
      const commit = () =>
        request(realApp)
          .post('/dispatch/commit')
          .set('Origin', origin)
          .set('Cookie', users.command.cookie)
          .send({ token: preview.body.token });
      expect((await commit()).status).toBe(200);
      expect((await commit()).status).toBe(409);
      await finish(id);
      expect((await post('crew', '/telemetry/stop')).status).toBe(200);
    });
    it('explains real assignment blockers and assigns only when the same readiness checks pass', async () => {
      const realApp = createApp(
        { checkDatabase: async () => {}, checkIntelligence: async () => {} },
        origin,
        auth,
        createEmergencyRouter(db, auth, (id) => events.publish(id)),
      );
      const id = await create();
      const path = `/incidents/${id}/assignment-readiness`;
      const readiness = () =>
        request(realApp).get(path).set('Cookie', users.command.cookie);
      const assign = () =>
        request(realApp)
          .post(`/incidents/${id}/assign`)
          .set('Origin', origin)
          .set('Cookie', users.command.cookie)
          .send({});
      expect((await request(realApp).get(path)).status).toBe(401);
      expect(
        (await request(realApp).get(path).set('Cookie', users.citizen.cookie))
          .status,
      ).toBe(403);
      const before = await db.hospitalResource.findUniqueOrThrow({
        where: { id: resourceId },
      });
      try {
        await db.ambulance.update({
          where: { id: ambulanceId },
          data: { status: 'AVAILABLE', sharing: false, locationAt: null },
        });
        await db.hospital.update({
          where: { id: hospitalId },
          data: { synthetic: true },
        });
        const blocked = await readiness();
        expect(blocked.status).toBe(200);
        expect(blocked.body.ready).toBe(false);
        expect(blocked.body.eligibleCrewCount).toBe(0);
        expect(blocked.body.eligibleBedCount).toBe(0);
        expect(blocked.body.blockers.join(' ')).toContain(
          'share live location',
        );
        expect(blocked.body.blockers.join(' ')).toContain('Sample hospitals');
        const rejected = await assign();
        expect(rejected.status).toBe(409);
        expect(rejected.body.message).toContain('Sample hospitals');
        expect(
          (await db.emergencyIncident.findUniqueOrThrow({ where: { id } }))
            .status,
        ).toBe('REQUESTED');
        expect(
          await db.ambulanceAssignment.count({ where: { incidentId: id } }),
        ).toBe(0);
        await db.hospital.update({
          where: { id: hospitalId },
          data: { synthetic: false },
        });
        await db.ambulance.update({
          where: { id: ambulanceId },
          data: { sharing: true, locationAt: new Date(Date.now() - 121000) },
        });
        expect((await readiness()).body.eligibleCrewCount).toBe(0);
        await db.ambulance.update({
          where: { id: ambulanceId },
          data: { locationAt: new Date(), latitude: 0, longitude: 0 },
        });
        expect((await readiness()).body.blockers.join(' ')).toContain(
          'within 50 km',
        );
        await db.ambulance.update({
          where: { id: ambulanceId },
          data: { latitude: 48.8566, longitude: 2.3522 },
        });
        await db.hospitalResource.update({
          where: { id: resourceId },
          data: { total: before.reserved + before.occupied, available: 0 },
        });
        expect((await readiness()).body.blockers.join(' ')).toContain(
          'actual bed capacity',
        );
        expect((await assign()).status).toBe(409);
        await db.hospitalResource.update({
          where: { id: resourceId },
          data: { total: before.total, available: before.available },
        });
        await db.emergencyIncident.update({
          where: { id },
          data: { requirement: 'CARDIAC' },
        });
        expect((await readiness()).body.blockers.join(' ')).toContain(
          'cardiac',
        );
        await db.emergencyIncident.update({
          where: { id },
          data: { requirement: 'GENERAL' },
        });
        const ready = await readiness();
        expect(ready.body.ready).toBe(true);
        expect(ready.body.eligibleCrewCount).toBeGreaterThan(0);
        expect(ready.body.blockers).toEqual([]);
        expect(
          (
            await db.hospitalResource.findUniqueOrThrow({
              where: { id: resourceId },
            })
          ).available,
        ).toBe(before.available);
        const assigned = await assign();
        expect(assigned.status).toBe(200);
        expect(assigned.body.ambulance.id).toBe(ambulanceId);
        expect(assigned.body.hospital.id).toBe(hospitalId);
        expect((await readiness()).status).toBe(409);
        await finish(id);
        expect(
          (await post('hospital', `/hospital/patients/${id}/discharge`)).status,
        ).toBe(200);
      } finally {
        await db.hospital.update({
          where: { id: hospitalId },
          data: { synthetic: false },
        });
        await db.ambulance.update({
          where: { id: ambulanceId },
          data: { sharing: false },
        });
      }
    });
    it('evaluates persistent scenarios without changing live incidents, crews or beds', async () => {
      const before = await db.hospitalResource.findUniqueOrThrow({
        where: { id: resourceId },
      });
      const active = await db.emergencyIncident.count();
      const input = {
        name: `Scenario ${fixture}`,
        latitude: 48.8566,
        longitude: 2.3522,
        count: 5,
        radius: 2,
        seed: 1,
        closedResources: [],
      };
      expect((await post('citizen', '/planning', input)).status).toBe(403);
      expect(
        (await post('command', '/planning', { ...input, count: 50 })).status,
      ).toBe(400);
      const result = await post('command', '/planning', input);
      expect(result.status, JSON.stringify(result.body)).toBe(201);
      expect(result.body.data.kind).toBe('hypothetical');
      expect(result.body.data.problem.incidents).toHaveLength(5);
      expect(
        (await agents.command.get('/planning')).body.some(
          (r: { id: string }) => r.id === result.body.id,
        ),
      ).toBe(true);
      expect(await db.emergencyIncident.count()).toBe(active);
      const after = await db.hospitalResource.findUniqueOrThrow({
        where: { id: resourceId },
      });
      expect([after.available, after.reserved, after.occupied]).toEqual([
        before.available,
        before.reserved,
        before.occupied,
      ]);
    });
    it('restricts real consultation signaling to assigned crew and hospital sessions', async () => {
      const id = await create();
      expect((await post('command', `/incidents/${id}/assign`)).status).toBe(
        200,
      );
      expect((await post('citizen', `/incidents/${id}/call`)).status).toBe(403);
      const call = await post('crew', `/incidents/${id}/call`);
      expect(call.status).toBe(200);
      expect((await post('hospital', `/incidents/${id}/call`)).body.id).toBe(
        call.body.id,
      );
      const crew = await socketFor('crew'),
        hospital = await socketFor('hospital'),
        stranger = await socketFor('other');
      await Promise.all(
        [crew, hospital, stranger].map((s) =>
          s.connected
            ? Promise.resolve()
            : new Promise<void>((resolve, reject) => {
                s.once('connect', resolve);
                s.once('connect_error', reject);
              }),
        ),
      );
      const join = (s: Socket) =>
        new Promise<{ ok: boolean; initiator?: boolean }>((resolve) =>
          s.emit('rtc:join', { callId: call.body.id }, resolve),
        );
      expect((await join(stranger)).ok).toBe(false);
      expect((await join(crew)).initiator).toBe(true);
      expect((await join(hospital)).ok).toBe(true);
      const duplicateCrew = await socketFor('crew');
      await new Promise<void>((resolve, reject) => {
        duplicateCrew.once('connect', resolve);
        duplicateCrew.once('connect_error', reject);
      });
      expect((await join(duplicateCrew)).ok).toBe(false);
      duplicateCrew.disconnect();
      const signal = new Promise<{ type: string; payload: { sdp: string } }>(
        (resolve) => hospital.once('rtc:signal', resolve),
      );
      const ack = await new Promise<{ ok: boolean }>((resolve) =>
        crew.emit(
          'rtc:signal',
          {
            callId: call.body.id,
            type: 'offer',
            payload: { type: 'offer', sdp: 'test-signaling-only' },
          },
          resolve,
        ),
      );
      expect(ack.ok).toBe(true);
      expect((await signal).payload.sdp).toBe('test-signaling-only');
      expect(
        (
          await new Promise<{ ok: boolean }>((resolve) =>
            stranger.emit(
              'rtc:signal',
              {
                callId: call.body.id,
                type: 'offer',
                payload: { type: 'offer', sdp: 'unauthorized' },
              },
              resolve,
            ),
          )
        ).ok,
      ).toBe(false);
      const ended = new Promise<void>((resolve) =>
        hospital.once('rtc:ended', () => resolve()),
      );
      expect(
        (
          await new Promise<{ ok: boolean }>((resolve) =>
            crew.emit('rtc:end', {}, resolve),
          )
        ).ok,
      ).toBe(true);
      expect(
        (
          await db.consultation.findUniqueOrThrow({
            where: { id: call.body.id },
          })
        ).status,
      ).toBe('ENDED');
      await ended;
      expect((await join(hospital)).ok).toBe(false);
      crew.disconnect();
      hospital.disconnect();
      stranger.disconnect();
      await finish(id);
    }, 15000);
    it('safely replays one offline mutation and rejects a conflicting reuse', async () => {
      const id = await create();
      const mutationKey = randomUUID();
      const body = {
        status: 'CANCELLED',
        expectedStatus: 'REQUESTED',
        mutationKey,
      };
      expect(
        (await post('citizen', `/incidents/${id}/status`, body)).status,
      ).toBe(200);
      expect(
        (await post('citizen', `/incidents/${id}/status`, body)).status,
      ).toBe(200);
      expect(
        await db.emergencyStatusHistory.count({ where: { incidentId: id } }),
      ).toBe(2);
      expect(
        (
          await post('citizen', `/incidents/${id}/status`, {
            ...body,
            status: 'COMPLETED',
          })
        ).status,
      ).toBe(409);
      expect(
        (
          await post('citizen', `/incidents/${id}/status`, {
            status: 'CANCELLED',
            expectedStatus: 'REQUESTED',
            mutationKey: randomUUID(),
          })
        ).status,
      ).toBe(409);
    });
    it('updates capacity with conflict checks, hands over care and releases a bed once on discharge', async () => {
      const before = await db.hospitalResource.findUniqueOrThrow({
        where: { id: resourceId },
      });
      const capacity = {
        total: before.total + 2,
        expectedUpdatedAt: before.updatedAt.toISOString(),
      };
      expect(
        (
          await post(
            'citizen',
            `/hospital/resources/${resourceId}/capacity`,
            capacity,
          )
        ).status,
      ).toBe(403);
      expect(
        (
          await post(
            'hospital',
            `/hospital/resources/${resourceId}/capacity`,
            capacity,
          )
        ).status,
      ).toBe(200);
      expect(
        (
          await post(
            'hospital',
            `/hospital/resources/${resourceId}/capacity`,
            capacity,
          )
        ).status,
      ).toBe(409);
      const current = await db.hospitalResource.findUniqueOrThrow({
        where: { id: resourceId },
      });
      expect(
        (
          await post('hospital', `/hospital/resources/${resourceId}/capacity`, {
            total: 0,
            expectedUpdatedAt: current.updatedAt.toISOString(),
          })
        ).status,
      ).toBe(409);
      const doctor = await post('hospital', '/hospital/doctors', {
        name: 'Verification Doctor',
        specialty: 'Emergency medicine',
      });
      expect(doctor.status).toBe(201);
      const id = await create();
      expect((await post('command', `/incidents/${id}/assign`)).status).toBe(
        200,
      );
      const input = {
        handover: 'Verification handover: observations recorded by crew.',
        doctorId: null,
        expectedUpdatedAt: null,
      };
      expect(
        (await post('citizen', `/incidents/${id}/care`, input)).status,
      ).toBe(404);
      const handover = await post('crew', `/incidents/${id}/care`, input);
      expect(handover.status).toBe(200);
      expect((await post('crew', `/incidents/${id}/care`, input)).status).toBe(
        409,
      );
      expect(
        (
          await post('crew', `/incidents/${id}/care`, {
            ...input,
            doctorId: doctor.body.id,
            expectedUpdatedAt: handover.body.updatedAt,
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await post('hospital', `/incidents/${id}/care`, {
            ...input,
            doctorId: randomUUID(),
            expectedUpdatedAt: handover.body.updatedAt,
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await post('hospital', `/incidents/${id}/care`, {
            ...input,
            doctorId: doctor.body.id,
            expectedUpdatedAt: handover.body.updatedAt,
          })
        ).status,
      ).toBe(200);
      await finish(id);
      const patients = await agents.hospital.get('/hospital/care');
      const patient = patients.body.patients.find(
        (p: { id: string }) => p.id === id,
      );
      expect(patient.care.doctorId).toBe(doctor.body.id);
      expect(patient.care.admittedAt).not.toBeNull();
      const occupied = await db.hospitalResource.findUniqueOrThrow({
        where: { id: resourceId },
      });
      expect(
        (await post('crew', `/hospital/patients/${id}/discharge`)).status,
      ).toBe(403);
      const results = await Promise.all([
        post('hospital', `/hospital/patients/${id}/discharge`),
        post('hospital', `/hospital/patients/${id}/discharge`),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      const after = await db.hospitalResource.findUniqueOrThrow({
        where: { id: resourceId },
      });
      expect(after.available).toBe(occupied.available + 1);
      expect(after.occupied).toBe(occupied.occupied - 1);
      expect(after.available + after.reserved + after.occupied).toBe(
        after.total,
      );
      expect(
        (await agents.citizen.get(`/incidents/${id}`)).body.hospital
          .confirmation,
      ).toBe('DISCHARGED');
    });
    it('requires command access for coverage and blocks suggestions while requests await dispatch', async () => {
      expect(
        (await request(app).post('/coverage').set('Origin', origin).send({}))
          .status,
      ).toBe(401);
      expect((await post('citizen', '/coverage')).status).toBe(403);
      expect(
        (await post('command', '/coverage', { responseMinutes: 100 })).status,
      ).toBe(400);
      const id = await create();
      const response = await post('command', '/coverage', {
        responseMinutes: 10,
      });
      expect(response.status).toBe(200);
      expect(response.body.moves).toEqual([]);
      expect(response.body.warnings.join(' ')).toContain('await dispatch');
      await advance(id, 'CANCELLED', 'citizen');
    });
    it('binds expiring single-use handover codes to the assigned receiving hospital', async () => {
      const id = await create();
      expect((await post('command', `/incidents/${id}/assign`)).status).toBe(
        200,
      );
      expect(
        (await post('citizen', `/incidents/${id}/handover-token`)).status,
      ).toBe(403);
      expect(
        (await post('crew', `/incidents/${id}/handover-token`)).status,
      ).toBe(409);
      for (const state of ['ACCEPTED', 'EN_ROUTE', 'AT_SCENE'])
        await advance(id, state);
      await post('hospital', `/incidents/${id}/confirm`);
      await advance(id, 'TO_HOSPITAL');
      const first = await post('crew', `/incidents/${id}/handover-token`);
      expect(first.status).toBe(201);
      expect(
        (
          await post('hospital', '/hospital/handover/receive', {
            code: first.body.code,
          })
        ).status,
      ).toBe(409);
      const second = await post('crew', `/incidents/${id}/handover-token`);
      expect(second.status).toBe(201);
      await advance(id, 'ARRIVED');
      expect(
        (
          await post('hospital', '/hospital/handover/receive', {
            code: first.body.code,
          })
        ).status,
      ).toBe(409);
      await db.handoverToken.updateMany({
        where: { incidentId: id, revokedAt: null },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      expect(
        (
          await post('hospital', '/hospital/handover/receive', {
            code: second.body.code,
          })
        ).status,
      ).toBe(409);
      const fresh = await post('crew', `/incidents/${id}/handover-token`);
      const stored = await db.handoverToken.findFirst({
        where: { incidentId: id, revokedAt: null },
      });
      expect(stored?.tokenHash).not.toContain(
        fresh.body.code.replace('RESQ-HANDOVER:', ''),
      );
      expect(
        (
          await post('crew', '/hospital/handover/receive', {
            code: fresh.body.code,
          })
        ).status,
      ).toBe(403);
      // A valid hospital role with another identity cannot redeem the assigned hospital's code.
      const outsiderPassword = randomBytes(24).toString('base64url');
      const outsiderEmail = `unassigned-${fixture}@workflow.resq.test`;
      const outsider = await auth.api.signUpEmail({
        body: {
          name: 'Unassigned hospital',
          email: outsiderEmail,
          password: outsiderPassword,
        },
      });
      users.outsider = { id: outsider.user.id, cookie: '', password: '' };
      await db.user.update({
        where: { id: outsider.user.id },
        data: { role: 'HOSPITAL' },
      });
      const outsiderAgent = request.agent(app);
      expect(
        (
          await outsiderAgent
            .post('/api/auth/sign-in/email')
            .set('Origin', origin)
            .send({ email: outsiderEmail, password: outsiderPassword })
        ).status,
      ).toBe(200);
      expect(
        (
          await outsiderAgent
            .post('/hospital/handover/receive')
            .set('Origin', origin)
            .send({ code: fresh.body.code })
        ).status,
      ).toBe(404);
      const responses = await Promise.all([
        post('hospital', '/hospital/handover/receive', {
          code: fresh.body.code,
        }),
        post('hospital', '/hospital/handover/receive', {
          code: fresh.body.code,
        }),
      ]);
      expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(
        (await post('crew', `/incidents/${id}/handover-token`)).status,
      ).toBe(409);
      expect(
        await db.emergencyStatusHistory.count({
          where: {
            incidentId: id,
            note: 'Receiving hospital acknowledged secure QR handover',
          },
        }),
      ).toBe(1);
      expect(
        (await db.emergencyIncident.findUnique({ where: { id } }))?.status,
      ).toBe('ARRIVED');
      await advance(id, 'COMPLETED', 'hospital');
      expect(
        (await post('hospital', `/hospital/patients/${id}/discharge`)).status,
      ).toBe(200);
    });
    it('issues hashed email-bound staff invitations and invalidates sessions on claim', async () => {
      const email = (
        await db.user.findUniqueOrThrow({ where: { id: users.other.id } })
      ).email;
      expect(
        (await post('citizen', '/team/invite', { email, role: 'HOSPITAL' }))
          .status,
      ).toBe(403);
      expect(
        (await post('command', '/team/invite', { email, role: 'COMMAND' }))
          .status,
      ).toBe(400);
      const invite = await post('command', '/team/invite', {
        email,
        role: 'HOSPITAL',
      });
      expect(invite.status).toBe(201);
      const saved = await db.accessInvite.findUniqueOrThrow({
        where: { id: invite.body.id },
      });
      expect(saved.tokenHash).not.toBe(invite.body.code);
      expect(
        (await post('citizen', '/team/claim', { code: invite.body.code }))
          .status,
      ).toBe(403);
      await db.accessInvite.update({
        where: { id: saved.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      expect(
        (await post('other', '/team/claim', { code: invite.body.code })).status,
      ).toBe(403);
      await db.accessInvite.update({
        where: { id: saved.id },
        data: { expiresAt: new Date(Date.now() + 60000) },
      });
      expect(
        (await post('other', '/team/claim', { code: invite.body.code })).status,
      ).toBe(200);
      expect(
        (await db.user.findUniqueOrThrow({ where: { id: users.other.id } }))
          .role,
      ).toBe('HOSPITAL');
      expect(
        (await db.accessInvite.findUniqueOrThrow({ where: { id: saved.id } }))
          .usedAt,
      ).not.toBeNull();
      expect((await agents.other.get('/incidents')).status).toBe(401);
      // Restore the isolated viewer used by the remaining live-scoping check.
      await db.user.update({
        where: { id: users.other.id },
        data: { role: 'CITIZEN' },
      });
      const login = await agents.other
        .post('/api/auth/sign-in/email')
        .set('Origin', origin)
        .send({ email, password: users.other.password });
      expect(login.status).toBe(200);
      users.other.cookie = login.headers['set-cookie']
        .map((c: string) => c.split(';')[0])
        .join('; ');
    });
    async function socketFor(who?: string) {
      const socket = connect(address, {
        transports: ['websocket'],
        reconnection: false,
        extraHeaders: {
          Origin: origin,
          ...(who ? { Cookie: users[who].cookie } : {}),
        },
      });
      sockets.push(socket);
      return socket;
    }
    it('authenticates live connections and sends updates only to authorized viewers', async () => {
      const anonymous = await socketFor();
      await new Promise<void>((resolve, reject) => {
        anonymous.once('connect_error', () => resolve());
        anonymous.once('connect', () =>
          reject(new Error('Anonymous connection accepted')),
        );
      });
      for (const who of ['citizen', 'command', 'other']) {
        const session = await request(app)
          .get('/api/auth/get-session')
          .set('Cookie', users[who].cookie);
        expect(
          session.body?.user?.id,
          `${who} fixture session before live connection`,
        ).toBe(users[who].id);
      }
      const owner = await socketFor('citizen');
      const command = await socketFor('command');
      const unrelated = await socketFor('other');
      await Promise.all(
        [owner, command, unrelated].map((s) =>
          s.connected
            ? Promise.resolve()
            : new Promise<void>((resolve, reject) => {
                s.once('connect', resolve);
                s.once('connect_error', reject);
              }),
        ),
      );
      const received: string[] = [];
      unrelated.on('incident:changed', () => received.push('unrelated'));
      const ownerEvent = new Promise<{ id: string }>((resolve) =>
        owner.once('incident:changed', resolve),
      );
      const commandEvent = new Promise<{ id: string }>((resolve) =>
        command.once('incident:changed', resolve),
      );
      const id = await create();
      expect((await ownerEvent).id).toBe(id);
      expect((await commandEvent).id).toBe(id);
      expect(received).toEqual([]);
      const disconnected = new Promise<void>((resolve) =>
        owner.once('disconnect', () => resolve()),
      );
      expect((await post('citizen', '/api/auth/sign-out')).status).toBe(200);
      await realtime.publish(id);
      await disconnected;
      expect(owner.connected).toBe(false);
      // Cleanup does not need the now-revoked session.
      await db.emergencyIncident.update({
        where: { id },
        data: { status: 'CANCELLED' },
      });
    }, 15000);
  },
);
