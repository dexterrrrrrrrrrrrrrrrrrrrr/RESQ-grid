import 'dotenv/config';
import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { randomUUID, randomBytes } from 'node:crypto';
import { createDatabase } from '../apps/api/src/database';
import { createAuth } from '../apps/api/src/auth';
import { createApp } from '../apps/api/src/app';
import { createEmergencyRouter } from '../apps/api/src/emergencies';
describe.skipIf(process.env.RUN_DB_TESTS !== '1')(
  'authorized persistent manual vitals',
  () => {
    const db = createDatabase(),
      origin = 'http://localhost:5173';
    const auth = createAuth(db, process.env.BETTER_AUTH_SECRET!, origin);
    const publish = vi.fn(async () => {});
    const app = createApp(
      { checkDatabase: async () => {}, checkIntelligence: async () => {} },
      origin,
      auth,
      createEmergencyRouter(db, auth, publish),
    );
    const people: Record<string, { id: string; cookie: string }> = {};
    const ids: string[] = [];
    let incidentId = '',
      ambulanceId = '',
      hospitalId = '';
    const input = {
      clientKey: randomUUID(),
      measuredAt: new Date().toISOString(),
      values: {
        spo2: 97,
        heartRate: 81,
        respiratoryRate: 17,
        temperature: 36.7,
      },
    };
    beforeAll(async () => {
      vi.stubEnv('HAPI_FHIR_URL', '');
      for (const [key, role] of Object.entries({
        citizen: 'CITIZEN',
        crew: 'AMBULANCE',
        otherCrew: 'AMBULANCE',
        hospital: 'HOSPITAL',
        otherHospital: 'HOSPITAL',
        command: 'COMMAND',
      })) {
        const email = `vitals-${key}-${randomUUID()}@verification.resq.test`,
          password = randomBytes(24).toString('base64url');
        const result = await auth.api.signUpEmail({
          body: { email, password, name: `Vitals test ${key}` },
        });
        ids.push(result.user.id);
        await db.user.update({
          where: { id: result.user.id },
          data: {
            role: role as 'CITIZEN' | 'AMBULANCE' | 'HOSPITAL' | 'COMMAND',
          },
        });
        const login = await request(app)
          .post('/api/auth/sign-in/email')
          .set('Origin', origin)
          .send({ email, password });
        expect(login.status).toBe(200);
        people[key] = {
          id: result.user.id,
          cookie: (login.headers['set-cookie'] as unknown as string[])
            .map((c) => c.split(';')[0])
            .join('; '),
        };
      }
      const patient = await db.patient.create({
        data: { userId: people.citizen.id },
      });
      const ambulance = await db.ambulance.create({
        data: {
          label: `VITALS-QA-${randomUUID()}`,
          latitude: 0,
          longitude: 0,
          crewId: people.crew.id,
          status: 'ASSIGNED',
        },
      });
      ambulanceId = ambulance.id;
      const hospital = await db.hospital.create({
        data: {
          name: 'Vitals QA facility',
          address: 'Isolated fixture',
          latitude: 0,
          longitude: 0,
          staffUserId: people.hospital.id,
          specialties: ['GENERAL'],
        },
      });
      hospitalId = hospital.id;
      const bed = await db.hospitalResource.create({
        data: { hospitalId, total: 1, available: 0, reserved: 1 },
      });
      const incident = await db.emergencyIncident.create({
        data: {
          requestKey: randomUUID(),
          patientId: patient.id,
          description: 'QA manual vitals; not a real patient',
          location: 'Fixture',
          latitude: 0,
          longitude: 0,
          status: 'ASSIGNED',
          assignment: { create: { ambulanceId } },
          reservation: { create: { resourceId: bed.id } },
        },
      });
      incidentId = incident.id;
    }, 30000);
    const send = (who: string, body: unknown = input) =>
      request(app)
        .post(`/incidents/${incidentId}/vitals`)
        .set('Origin', origin)
        .set('Cookie', people[who].cookie)
        .send(body);
    const read = (who: string) =>
      request(app)
        .get(`/incidents/${incidentId}/vitals`)
        .set('Cookie', people[who].cookie);
    it('saves crew readings once and makes the same saved values available to the receiving hospital', async () => {
      expect((await send('crew')).status).toBe(201);
      expect((await send('crew')).status).toBe(201);
      const hospital = await read('hospital');
      expect(hospital.status).toBe(200);
      expect(hospital.body.readings).toHaveLength(1);
      expect(hospital.body.readings[0]).toMatchObject({
        values: input.values,
        source: 'CREW_MANUAL',
        recordedBy: 'Vitals test crew',
        fhirSyncedAt: null,
      });
      expect(hospital.body.fhirConfigured).toBe(false);
      expect(hospital.body.canRecord).toBe(false);
      expect(publish).toHaveBeenCalledWith(incidentId);
      expect(await db.vitalReading.count({ where: { incidentId } })).toBe(1);
    });
    it('blocks unassigned staff, citizen access and hospital writes', async () => {
      for (const who of ['otherCrew', 'otherHospital', 'citizen'])
        expect((await read(who)).status).toBe(404);
      expect((await send('otherCrew')).status).toBe(404);
      expect((await send('hospital')).status).toBe(403);
      expect((await read('command')).status).toBe(200);
    });
    it('rejects changed duplicate submissions, future dates and impossible values', async () => {
      expect(
        (await send('crew', { ...input, values: { spo2: 98 } })).status,
      ).toBe(409);
      expect(
        (
          await send('crew', {
            ...input,
            clientKey: randomUUID(),
            measuredAt: new Date(Date.now() + 3600000).toISOString(),
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await send('crew', {
            ...input,
            clientKey: randomUUID(),
            values: { spo2: 101 },
          })
        ).status,
      ).toBe(400);
      expect(await db.vitalReading.count({ where: { incidentId } })).toBe(1);
    });
    it('keeps confirmed readings when FHIR is offline and never claims a successful sync', async () => {
      vi.stubEnv('HAPI_FHIR_URL', 'http://127.0.0.1:1/baseR4');
      const result = await request(app)
        .post(`/incidents/${incidentId}/vitals/sync`)
        .set('Origin', origin)
        .set('Cookie', people.hospital.cookie)
        .send({});
      expect(result.status).toBe(200);
      expect(result.body.readings[0].fhirSyncedAt).toBeNull();
      vi.stubEnv('HAPI_FHIR_URL', '');
    });
    it('blocks new crew readings after closure and keeps the prior hospital history', async () => {
      await db.emergencyIncident.update({
        where: { id: incidentId },
        data: { status: 'COMPLETED' },
      });
      expect(
        (await send('crew', { ...input, clientKey: randomUUID() })).status,
      ).toBe(409);
      expect((await read('hospital')).body.readings).toHaveLength(1);
    });
    afterAll(async () => {
      vi.unstubAllEnvs();
      if (incidentId)
        await db.emergencyIncident.deleteMany({ where: { id: incidentId } });
      if (ambulanceId)
        await db.ambulance.deleteMany({ where: { id: ambulanceId } });
      if (hospitalId)
        await db.hospital.deleteMany({ where: { id: hospitalId } });
      await db.patient.deleteMany({ where: { userId: { in: ids } } });
      await db.user.deleteMany({ where: { id: { in: ids } } });
      await db.$disconnect();
    });
  },
);
