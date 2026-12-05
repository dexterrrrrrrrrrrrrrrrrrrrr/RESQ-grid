import 'dotenv/config';
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import request from 'supertest';
import { randomUUID, createHash } from 'node:crypto';
import { createDatabase } from '../apps/api/src/database.js';
import { createAuth } from '../apps/api/src/auth.js';
import { createApp } from '../apps/api/src/app.js';
import { createEmergencyRouter } from '../apps/api/src/emergencies.js';
describe.skipIf(process.env.RUN_DB_TESTS !== '1')(
  'Multilingual SOS and trusted tracking privacy',
  () => {
    const origin = 'http://localhost:5173',
      db = createDatabase();
    const auth = createAuth(db, process.env.BETTER_AUTH_SECRET!, origin);
    const app = createApp(
      { checkDatabase: async () => {}, checkIntelligence: async () => {} },
      origin,
      auth,
      createEmergencyRouter(db, auth, async () => {}),
    );
    const staff = request.agent(app);
    const owner = request.agent(app),
      other = request.agent(app),
      users: string[] = [];
    let id: string, token: string, linkId: string;
    beforeAll(async () => {
      for (const agent of [owner, other]) {
        const response = await agent
          .post('/api/auth/sign-in/anonymous')
          .set('Origin', origin)
          .send({});
        expect(response.status).toBe(200);
        users.push(response.body.user.id);
      }
      const email = `translation-staff-${randomUUID()}@verification.resq.test`;
      const password = randomUUID() + randomUUID();
      const registered = await auth.api.signUpEmail({
        body: { email, password, name: 'Translation staff QA' },
      });
      users.push(registered.user.id);
      await db.user.update({
        where: { id: registered.user.id },
        data: { role: 'COMMAND' },
      });
      expect(
        (
          await staff
            .post('/api/auth/sign-in/email')
            .set('Origin', origin)
            .send({ email, password })
        ).status,
      ).toBe(200);
      const result = await owner.post('/incidents').set('Origin', origin).send({
        requestKey: randomUUID(),
        description: 'ನನಗೆ ಸಹಾಯ ಬೇಕು. ನಾನು ಬಸ್ ನಿಲ್ದಾಣದ ಬಳಿ ಇದ್ದೇನೆ.',
        sourceLanguage: 'kn-IN',
        englishTranslation: 'I need help. I am near the bus stop.',
        location: 'Private synthetic address',
        latitude: 12.9,
        longitude: 77.6,
      });
      expect(result.status).toBe(201);
      id = result.body.id;
    }, 20000);
    afterAll(async () => {
      await db.emergencyIncident.deleteMany({
        where: { patient: { userId: { in: users } } },
      });
      await db.patient.deleteMany({ where: { userId: { in: users } } });
      await db.user.deleteMany({ where: { id: { in: users } } });
      await db.$disconnect();
    });
    it('persists original Kannada with the separate sender-reviewed English text', async () => {
      const result = await owner.get(`/incidents/${id}`);
      expect(result.body.sourceLanguage).toBe('kn-IN');
      expect(result.body.description).toContain('ಸಹಾಯ');
      expect(result.body.englishTranslation).toContain('bus stop');
      const row = await db.emergencyIncident.findUniqueOrThrow({
        where: { id },
      });
      expect(row.description).toBe(result.body.description);
    });
    it('shows both language versions to authorized command but keeps sharing under citizen control', async () => {
      const result = await staff.get(`/incidents/${id}`);
      expect(result.status).toBe(200);
      expect(result.body.description).toContain('ಸಹಾಯ');
      expect(result.body.englishTranslation).toContain('bus stop');
      expect(
        (
          await staff
            .post(`/incidents/${id}/tracking-links`)
            .set('Origin', origin)
            .send({ hours: 1 })
        ).status,
      ).toBe(404);
    });
    it('only lets the current citizen owner create, list or revoke links', async () => {
      expect(
        (
          await request(app)
            .post(`/incidents/${id}/tracking-links`)
            .set('Origin', origin)
            .send({ hours: 1 })
        ).status,
      ).toBe(401);
      expect((await other.get(`/incidents/${id}/tracking-links`)).status).toBe(
        404,
      );
      expect(
        (
          await other
            .post(`/incidents/${id}/tracking-links`)
            .set('Origin', origin)
            .send({ hours: 1 })
        ).status,
      ).toBe(404);
      const made = await owner
        .post(`/incidents/${id}/tracking-links`)
        .set('Origin', origin)
        .send({ hours: 1 });
      expect(made.status).toBe(201);
      token = made.body.token;
      linkId = made.body.id;
      const row = await db.trackingLink.findUniqueOrThrow({
        where: { id: linkId },
      });
      expect(row.tokenHash).toBe(
        createHash('sha256').update(token).digest('hex'),
      );
      expect(JSON.stringify(row)).not.toContain(token);
      expect(
        (
          await other
            .post(`/incidents/${id}/tracking-links/${linkId}/revoke`)
            .set('Origin', origin)
            .send({})
        ).status,
      ).toBe(404);
    });
    it('allows a signed-out contact to read only status/times/hospital and no clinical or precise location fields', async () => {
      const result = await request(app).post('/tracking/view').send({ token });
      expect(result.status).toBe(200);
      expect(result.headers['cache-control']).toBe('no-store');
      expect(Object.keys(result.body).sort()).toEqual(
        [
          'status',
          'updatedAt',
          'checkedAt',
          'expiresAt',
          'hospital',
          'timeline',
          'location',
          'ambulanceLocation',
        ].sort(),
      );
      expect(result.body.status).toBe('REQUESTED');
      expect(result.body.location).toBeNull();
      expect(result.body.ambulanceLocation).toBeNull();
      expect(result.body.timeline.length).toBe(1);
      expect(Object.keys(result.body.timeline[0]).sort()).toEqual([
        'at',
        'status',
      ]);
      for (const text of [
        'Private synthetic address',
        'ಸಹಾಯ',
        users[0],
        id,
        token,
        'description',
        'latitude',
        'longitude',
        'citizenName',
        'messages',
      ])
        expect(JSON.stringify(result.body)).not.toContain(text);
      const listed = await owner.get(`/incidents/${id}/tracking-links`);
      expect(listed.body[0].id).toBe(linkId);
      expect(JSON.stringify(listed.body)).not.toContain(token);
    });
    it('shares coordinates only with explicit permission and hides stale, stopped or released crew GPS', async () => {
      const made = await owner
        .post(`/incidents/${id}/tracking-links`)
        .set('Origin', origin)
        .send({ hours: 1, shareLocation: true });
      expect(made.status).toBe(201);
      expect(made.body.shareLocation).toBe(true);
      const crew = await db.ambulance.create({
        data: {
          label: `tracking-${randomUUID()}`,
          latitude: 12.91,
          longitude: 77.61,
          sharing: true,
          locationAt: new Date(),
          accuracy: 15,
        },
      });
      await db.ambulanceAssignment.create({
        data: { incidentId: id, ambulanceId: crew.id },
      });
      const read = () =>
        request(app).post('/tracking/view').send({ token: made.body.token });
      try {
        const fresh = await read();
        expect(fresh.body.location).toEqual({
          latitude: 12.9,
          longitude: 77.6,
        });
        expect(fresh.body.ambulanceLocation).toMatchObject({
          latitude: 12.91,
          longitude: 77.61,
          accuracy: 15,
        });
        await db.ambulance.update({
          where: { id: crew.id },
          data: { latitude: 12.92, locationAt: new Date() },
        });
        expect((await read()).body.ambulanceLocation.latitude).toBe(12.92);
        await db.ambulance.update({
          where: { id: crew.id },
          data: { locationAt: new Date(Date.now() - 121000) },
        });
        expect((await read()).body.ambulanceLocation).toBeNull();
        await db.ambulance.update({
          where: { id: crew.id },
          data: { locationAt: new Date(), sharing: false },
        });
        expect((await read()).body.ambulanceLocation).toBeNull();
        await db.ambulance.update({
          where: { id: crew.id },
          data: { sharing: true },
        });
        await db.ambulanceAssignment.update({
          where: { incidentId: id },
          data: { releasedAt: new Date() },
        });
        expect((await read()).body.ambulanceLocation).toBeNull();
        const statusOnly = await request(app)
          .post('/tracking/view')
          .send({ token });
        expect(statusOnly.body.location).toBeNull();
        expect(statusOnly.body.ambulanceLocation).toBeNull();
        await owner
          .post(`/incidents/${id}/tracking-links/${made.body.id}/revoke`)
          .set('Origin', origin)
          .send({});
        expect((await read()).status).toBe(404);
      } finally {
        await db.ambulanceAssignment.deleteMany({
          where: { ambulanceId: crew.id },
        });
        await db.ambulance.delete({ where: { id: crew.id } });
      }
    });
    it('requires trusted origin for link management and rejects malformed lifetime/token', async () => {
      expect(
        (await owner.post(`/incidents/${id}/tracking-links`).send({ hours: 1 }))
          .status,
      ).toBe(403);
      expect(
        (
          await owner
            .post(`/incidents/${id}/tracking-links`)
            .set('Origin', origin)
            .send({ hours: 999 })
        ).status,
      ).toBe(400);
      expect(
        (await request(app).post('/tracking/view').send({ token: id })).status,
      ).toBe(404);
      expect(
        (
          await request(app)
            .post('/tracking/view')
            .send({ token: 'x'.repeat(43) })
        ).status,
      ).toBe(404);
    });
    it('reflects updated response status without giving a contact mutation rights', async () => {
      await db.emergencyIncident.update({
        where: { id },
        data: { status: 'CANCELLED' },
      });
      expect(
        (await request(app).post('/tracking/view').send({ token })).body.status,
      ).toBe('CANCELLED');
      expect(
        (
          await request(app)
            .post(`/incidents/${id}/status`)
            .set('Origin', origin)
            .send({ token, status: 'COMPLETED' })
        ).status,
      ).toBe(401);
      expect(
        (
          await owner
            .post(`/incidents/${id}/tracking-links`)
            .set('Origin', origin)
            .send({ hours: 1 })
        ).status,
      ).toBe(409);
      await db.emergencyIncident.update({
        where: { id },
        data: { status: 'REQUESTED' },
      });
    });
    it('revokes idempotently and immediately refuses future reads', async () => {
      for (let i = 0; i < 2; i++)
        expect(
          (
            await owner
              .post(`/incidents/${id}/tracking-links/${linkId}/revoke`)
              .set('Origin', origin)
              .send({})
          ).status,
        ).toBe(200);
      expect(
        (await request(app).post('/tracking/view').send({ token })).status,
      ).toBe(404);
      expect((await owner.get(`/incidents/${id}/tracking-links`)).body).toEqual(
        [],
      );
    });
    it('expires links on the server and bounds concurrently created active links', async () => {
      const made = await owner
        .post(`/incidents/${id}/tracking-links`)
        .set('Origin', origin)
        .send({ hours: 1 });
      expect(made.status).toBe(201);
      await db.trackingLink.update({
        where: { id: made.body.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      expect(
        (
          await request(app)
            .post('/tracking/view')
            .send({ token: made.body.token })
        ).status,
      ).toBe(404);
      const results = await Promise.all(
        Array.from({ length: 4 }, () =>
          owner
            .post(`/incidents/${id}/tracking-links`)
            .set('Origin', origin)
            .send({ hours: 1 }),
        ),
      );
      expect(results.filter((r) => r.status === 201)).toHaveLength(3);
      expect(results.filter((r) => r.status === 409)).toHaveLength(1);
    });
  },
);
