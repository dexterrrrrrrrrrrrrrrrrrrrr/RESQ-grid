import 'dotenv/config';
import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { randomUUID, randomBytes } from 'node:crypto';
import { createDatabase } from '../apps/api/src/database';
import { createAuth } from '../apps/api/src/auth';
import { createApp } from '../apps/api/src/app';
import { createEmergencyRouter } from '../apps/api/src/emergencies';
describe.skipIf(process.env.RUN_DB_TESTS !== '1')(
  'response escalation and hospital readiness',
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
    const get = (who: string, path: string) =>
      request(app).get(path).set('Cookie', people[who].cookie);
    const post = (who: string, path: string, body: unknown) =>
      request(app)
        .post(path)
        .set('Origin', origin)
        .set('Cookie', people[who].cookie)
        .send(body);
    const feed = () => get('command', '/incidents/review-alerts');
    const readinessPath = () => `/incidents/${incidentId}/hospital-readiness`;
    let doctorId = '',
      replacementId = '';
    it('rejects unauthorized coordination and untrusted mutations', async () => {
      expect((await request(app).get('/incidents/review-alerts')).status).toBe(
        401,
      );
      expect((await get('crew', '/incidents/review-alerts')).status).toBe(403);
      for (const who of ['citizen', 'otherCrew', 'otherHospital'])
        expect((await get(who, readinessPath())).status).toBe(404);
      expect((await post('crew', readinessPath(), {})).status).toBe(403);
      expect(
        (
          await request(app)
            .post(readinessPath())
            .set('Cookie', people.hospital.cookie)
            .send({})
        ).status,
      ).toBe(403);
    });
    it('persists occurrence-scoped command acknowledgement without hiding an unresolved delay', async () => {
      const old = new Date(Date.now() - 180000);
      await db.ambulanceAssignment.update({
        where: { incidentId },
        data: { createdAt: old },
      });
      await db.hospitalReservation.update({
        where: { incidentId },
        data: { createdAt: old },
      });
      const first = await feed();
      expect(first.status).toBe(200);
      const alerts = first.body.alerts.filter(
        (a: { incidentId: string }) => a.incidentId === incidentId,
      );
      expect(alerts.map((a: { kind: string }) => a.kind)).toEqual(
        expect.arrayContaining(['CREW_WAIT', 'HOSPITAL_WAIT', 'CREW_GPS']),
      );
      const alert = alerts.find(
        (a: { kind: string }) => a.kind === 'CREW_WAIT',
      );
      const path = `/incidents/${incidentId}/review-alerts/acknowledge`,
        body = { kind: alert.kind, occurrence: alert.occurrence };
      expect((await post('command', path, body)).status).toBe(200);
      expect((await post('command', path, body)).status).toBe(200);
      expect(
        await db.escalationAcknowledgement.count({
          where: { incidentId, kind: 'CREW_WAIT' },
        }),
      ).toBe(1);
      const again = await feed();
      expect(
        again.body.alerts.find(
          (a: { incidentId: string; kind: string }) =>
            a.incidentId === incidentId && a.kind === 'CREW_WAIT',
        ).acknowledgedBy,
      ).toBe('Vitals test command');
      expect(
        (
          await post('command', path, {
            kind: 'CREW_WAIT',
            occurrence: 'obsolete',
          })
        ).status,
      ).toBe(409);
      expect((await post('command', path, {})).status).toBe(400);
    });
    it('keeps hospital readiness versioned, scoped to the receiving hospital and independent of bed capacity', async () => {
      const doctor = await db.doctor.create({
        data: {
          hospitalId,
          name: 'QA receiving clinician',
          specialty: 'GENERAL',
        },
      });
      doctorId = doctor.id;
      const bedBefore = await db.hospitalResource.findFirstOrThrow({
        where: { hospitalId },
      });
      const body = {
        version: 0,
        bedReady: true,
        equipmentReady: true,
        doctorId,
        instructions: 'Use emergency entrance B',
      };
      expect(
        (
          await post('hospital', readinessPath(), {
            ...body,
            doctorId: randomUUID(),
          })
        ).status,
      ).toBe(400);
      expect((await post('otherHospital', readinessPath(), body)).status).toBe(
        404,
      );
      expect((await post('hospital', readinessPath(), body)).status).toBe(200);
      const pending = await get('crew', readinessPath());
      expect(pending.body.ready).toBe(false);
      expect(pending.body.canEdit).toBe(false);
      expect(pending.body.instructions).toBe(body.instructions);
      expect(
        (await post('hospital', `/incidents/${incidentId}/confirm`, {})).status,
      ).toBe(200);
      const ready = await get('command', readinessPath());
      expect(ready.body.ready).toBe(true);
      expect(ready.body.version).toBe(1);
      expect((await post('hospital', readinessPath(), body)).status).toBe(409);
      expect(
        (await db.hospitalResource.findFirstOrThrow({ where: { hospitalId } }))
          .available,
      ).toBe(bedBefore.available);
      await db.doctor.update({
        where: { id: doctorId },
        data: { active: false },
      });
      expect((await get('crew', readinessPath())).body.ready).toBe(false);
      await db.doctor.update({
        where: { id: doctorId },
        data: { active: true },
      });
    });
    it('requires reviewed, fresh eligible replacement and rejects concurrent or already accepted reassignment', async () => {
      const replacement = await db.ambulance.create({
        data: {
          label: `COORD-QA-${randomUUID()}`,
          crewId: people.otherCrew.id,
          latitude: 0,
          longitude: 0,
          status: 'AVAILABLE',
          sharing: true,
          locationAt: new Date(),
        },
      });
      replacementId = replacement.id;
      const options = await get(
        'command',
        `/incidents/${incidentId}/reassignment-options`,
      );
      expect(options.status).toBe(200);
      expect(
        options.body.candidates.some(
          (c: { id: string }) => c.id === replacementId,
        ),
      ).toBe(true);
      const path = `/incidents/${incidentId}/reassign`,
        body = {
          assignmentId: options.body.assignmentId,
          ambulanceId: replacementId,
          reviewed: true,
        };
      expect(
        (await post('command', path, { ...body, reviewed: false })).status,
      ).toBe(400);
      await db.ambulance.update({
        where: { id: replacementId },
        data: { locationAt: new Date(Date.now() - 180000) },
      });
      expect((await post('command', path, body)).status).toBe(409);
      await db.ambulance.update({
        where: { id: replacementId },
        data: { locationAt: new Date() },
      });
      const call = await db.consultation.create({
        data: { incidentId, createdBy: people.crew.id },
      });
      expect((await post('command', path, body)).status).toBe(409);
      await db.consultation.update({
        where: { id: call.id },
        data: { endedAt: new Date(), status: 'ENDED' },
      });
      const results = await Promise.all([
        post('command', path, body),
        post('command', path, body),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      const reservation = await db.hospitalReservation.findUniqueOrThrow({
        where: { incidentId },
      });
      expect(reservation.status).toBe('CONFIRMED');
      expect(
        (
          await db.hospitalResource.findUniqueOrThrow({
            where: { id: reservation.resourceId },
          })
        ).reserved,
      ).toBe(1);
      expect((await get('crew', readinessPath())).status).toBe(404);
      expect((await get('otherCrew', readinessPath())).status).toBe(200);
      expect(
        (await feed()).body.alerts.some(
          (a: { incidentId: string; kind: string }) =>
            a.incidentId === incidentId && a.kind === 'CREW_WAIT',
        ),
      ).toBe(false);
      await db.emergencyIncident.update({
        where: { id: incidentId },
        data: { status: 'ACCEPTED' },
      });
      expect(
        (await get('command', `/incidents/${incidentId}/reassignment-options`))
          .status,
      ).toBe(409);
    });
    const capacityPath = () => `/incidents/${incidentId}/capacity-review`;
    let capacityReviewId = '',
      alternativeResourceId = '';
    const reviewKey = randomUUID();
    const capacityRequest = () => ({
      clientKey: reviewKey,
      requirement: 'GENERAL',
      reason:
        'Another critical arrival needs clinician-led capacity coordination.',
    });
    it('scopes second-opinion requests, validates input, and preserves idempotent requests', async () => {
      expect((await request(app).get(capacityPath())).status).toBe(401);
      expect((await request(app).get('/capacity-reviews')).status).toBe(401);
      for (const who of ['citizen', 'otherHospital', 'crew'])
        expect((await get(who, capacityPath())).status).toBe(404);
      expect((await get('hospital', '/capacity-reviews')).status).toBe(403);
      expect(
        (await post('otherCrew', capacityPath(), capacityRequest())).status,
      ).toBe(403);
      expect(
        (await post('otherHospital', capacityPath(), capacityRequest())).status,
      ).toBe(404);
      expect(
        (
          await post('hospital', capacityPath(), {
            ...capacityRequest(),
            reason: 'short',
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await request(app)
            .post(capacityPath())
            .set('Cookie', people.hospital.cookie)
            .send(capacityRequest())
        ).status,
      ).toBe(403);
      const first = await post('hospital', capacityPath(), capacityRequest());
      expect(first.status).toBe(200);
      capacityReviewId = first.body.id;
      expect(
        (await post('hospital', capacityPath(), capacityRequest())).body.id,
      ).toBe(capacityReviewId);
      expect(
        (
          await post('hospital', capacityPath(), {
            ...capacityRequest(),
            reason: 'Changed request cannot reuse the same key',
          })
        ).status,
      ).toBe(409);
      expect(
        (
          await post('hospital', capacityPath(), {
            ...capacityRequest(),
            clientKey: randomUUID(),
          })
        ).status,
      ).toBe(409);
      expect(await db.capacityReview.count({ where: { incidentId } })).toBe(1);
      expect((await get('otherCrew', capacityPath())).body.canReview).toBe(
        false,
      );
      expect(
        (await get('command', '/capacity-reviews')).body.reviews.some(
          (r: { id: string }) => r.id === capacityReviewId,
        ),
      ).toBe(true);
    });
    it('offers matching available alternatives and rejects stale or incompatible capacity without releasing the reserved bed', async () => {
      const alternative = await db.hospital.create({
        data: {
          name: 'Capacity QA alternative',
          address: 'Fixture only',
          latitude: 0.01,
          longitude: 0.01,
          staffUserId: people.otherHospital.id,
          specialties: ['CARDIAC'],
        },
      });
      const bed = await db.hospitalResource.create({
        data: { hospitalId: alternative.id, total: 1, available: 1 },
      });
      alternativeResourceId = bed.id;
      expect(
        (await get('command', capacityPath())).body.alternatives.some(
          (a: { resourceId: string }) => a.resourceId === bed.id,
        ),
      ).toBe(false);
      const decision = {
        reviewId: capacityReviewId,
        version: 1,
        status: 'SEEK_ALTERNATIVE',
        opinion:
          'Discussed with hospital clinician; seek receiving acceptance.',
        alternativeResourceId: bed.id,
        coordinated: true,
      };
      expect(
        (await post('command', `${capacityPath()}/decision`, decision)).status,
      ).toBe(409);
      await db.hospital.update({
        where: { id: alternative.id },
        data: { specialties: ['GENERAL'] },
      });
      const options = await get('command', capacityPath());
      expect(
        options.body.alternatives.some(
          (a: { resourceId: string }) => a.resourceId === bed.id,
        ),
      ).toBe(true);
      expect(
        options.body.alternatives.every(
          (a: { resourceId: string }) => a.resourceId !== undefined,
        ),
      ).toBe(true);
      await db.hospitalResource.update({
        where: { id: bed.id },
        data: { available: 0, occupied: 1 },
      });
      expect(
        (await post('command', `${capacityPath()}/decision`, decision)).status,
      ).toBe(409);
      expect(
        (await get('hospital', capacityPath())).body.reviews[0].status,
      ).toBe('PENDING');
      await db.hospitalResource.update({
        where: { id: bed.id },
        data: { available: 1, occupied: 0 },
      });
    });
    it('allows one independent versioned opinion without booking the alternative or changing the first patient reservation', async () => {
      const reservation = await db.hospitalReservation.findUniqueOrThrow({
        where: { incidentId },
      });
      const original = await db.hospitalResource.findUniqueOrThrow({
        where: { id: reservation.resourceId },
      });
      const decision = {
        reviewId: capacityReviewId,
        version: 1,
        status: 'SEEK_ALTERNATIVE',
        opinion:
          'Hospital clinician consulted; contact the alternative before movement.',
        alternativeResourceId,
        coordinated: true,
      };
      expect(
        (await post('hospital', `${capacityPath()}/decision`, decision)).status,
      ).toBe(403);
      expect(
        (
          await post('command', `${capacityPath()}/decision`, {
            ...decision,
            coordinated: false,
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await post('command', `${capacityPath()}/decision`, {
            ...decision,
            version: 2,
          })
        ).status,
      ).toBe(409);
      const results = await Promise.all([
        post('command', `${capacityPath()}/decision`, decision),
        post('command', `${capacityPath()}/decision`, decision),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      const reloaded = await get('hospital', capacityPath());
      expect(reloaded.body.reviews[0]).toMatchObject({
        status: 'SEEK_ALTERNATIVE',
        reviewerName: 'Vitals test command',
        version: 2,
        alternativeName: 'Capacity QA alternative',
      });
      expect(
        await db.hospitalReservation.findUniqueOrThrow({
          where: { incidentId },
        }),
      ).toEqual(reservation);
      expect(
        await db.hospitalResource.findUniqueOrThrow({
          where: { id: original.id },
        }),
      ).toEqual(original);
      expect(
        (
          await db.hospitalResource.findUniqueOrThrow({
            where: { id: alternativeResourceId },
          })
        ).available,
      ).toBe(1);
      expect(
        (await get('command', '/capacity-reviews')).body.reviews.some(
          (r: { id: string }) => r.id === capacityReviewId,
        ),
      ).toBe(false);
      expect(
        await db.auditEvent.count({
          where: {
            incidentId,
            action: { startsWith: 'Independent capacity review:' },
          },
        }),
      ).toBe(1);
      // Same human account cannot request and then review after a role change.
      await db.user.update({
        where: { id: people.hospital.id },
        data: { role: 'COMMAND' },
      });
      const key = randomUUID();
      await db.capacityReview.create({
        data: {
          incidentId,
          clientKey: key,
          requirement: 'GENERAL',
          reason: 'Self review protection fixture',
          requestedBy: people.hospital.id,
          requesterName: 'Requester',
        },
      });
      const own = await db.capacityReview.findUniqueOrThrow({
        where: { clientKey: key },
      });
      expect(
        (
          await post('hospital', `${capacityPath()}/decision`, {
            ...decision,
            reviewId: own.id,
          })
        ).status,
      ).toBe(403);
      await db.user.update({
        where: { id: people.hospital.id },
        data: { role: 'HOSPITAL' },
      });
    });
    it('makes readiness read-only and removes alerts when a response closes', async () => {
      await db.emergencyIncident.update({
        where: { id: incidentId },
        data: { status: 'CANCELLED' },
      });
      expect((await get('hospital', capacityPath())).body.canRequest).toBe(
        false,
      );
      expect((await get('command', capacityPath())).body.canReview).toBe(false);
      expect(
        (
          await post('hospital', capacityPath(), {
            ...capacityRequest(),
            clientKey: randomUUID(),
          })
        ).status,
      ).toBe(409);
      const pendingReview = await db.capacityReview.findFirstOrThrow({
        where: { incidentId, status: 'PENDING' },
      });
      expect(
        (
          await post('command', `${capacityPath()}/decision`, {
            reviewId: pendingReview.id,
            version: 1,
            status: 'KEEP_RESERVATION',
            opinion: 'Closed responses cannot receive a new decision.',
            alternativeResourceId: null,
            coordinated: true,
          })
        ).status,
      ).toBe(409);
      const result = await get('hospital', readinessPath());
      expect(result.body.canEdit).toBe(false);
      expect(result.body.ready).toBe(false);
      expect(
        (
          await post('hospital', readinessPath(), {
            version: 1,
            bedReady: false,
            equipmentReady: false,
            doctorId: null,
            instructions: '',
          })
        ).status,
      ).toBe(409);
      expect(
        (await feed()).body.alerts.some(
          (a: { incidentId: string }) => a.incidentId === incidentId,
        ),
      ).toBe(false);
    });
    afterAll(async () => {
      vi.unstubAllEnvs();
      if (incidentId)
        await db.emergencyIncident.deleteMany({ where: { id: incidentId } });
      await db.ambulance.deleteMany({
        where: { id: { in: [ambulanceId, replacementId].filter(Boolean) } },
      });
      await db.hospital.deleteMany({ where: { staffUserId: { in: ids } } });
      await db.patient.deleteMany({ where: { userId: { in: ids } } });
      await db.user.deleteMany({ where: { id: { in: ids } } });
      await db.$disconnect();
    });
  },
);
