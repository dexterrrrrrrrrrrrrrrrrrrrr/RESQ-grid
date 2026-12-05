import 'dotenv/config';
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import request from 'supertest';
import { randomBytes, randomUUID } from 'node:crypto';
import { createDatabase } from '../apps/api/src/database.js';
import { createAuth } from '../apps/api/src/auth.js';
import { createApp } from '../apps/api/src/app.js';
import { createEmergencyRouter } from '../apps/api/src/emergencies.js';
const origin = 'http://localhost:5173';
const enabled = process.env.RUN_DB_TESTS === '1';
describe.skipIf(!enabled)('Immediate guest SOS privacy and continuity', () => {
  const db = createDatabase();
  const auth = createAuth(db, process.env.BETTER_AUTH_SECRET!, origin);
  const app = createApp(
    { checkDatabase: async () => {}, checkIntelligence: async () => {} },
    origin,
    auth,
    createEmergencyRouter(db, auth, async () => {}),
  );
  const guest = request.agent(app),
    other = request.agent(app),
    staff = request.agent(app),
    citizen = request.agent(app);
  const fixture = randomUUID();
  const users: string[] = [];
  const password = randomBytes(24).toString('base64url');
  const input = {
    requestKey: randomUUID(),
    description: 'Emergency assistance requested. No further details provided.',
    location: 'Supplied QA coordinates',
    latitude: 48.8566,
    longitude: 2.3522,
  };
  let guestId: string,
    otherId: string,
    staffId: string,
    citizenId: string,
    incidentId: string,
    oldCookie: string;
  beforeAll(async () => {
    const response = await guest
      .post('/api/auth/sign-in/anonymous')
      .set('Origin', origin)
      .send({ role: 'COMMAND', isAnonymous: false });
    expect(response.status).toBe(200);
    guestId = response.body.user.id;
    users.push(guestId);
    oldCookie = response.headers['set-cookie']
      .map((c: string) => c.split(';')[0])
      .join('; ');
    const second = await other
      .post('/api/auth/sign-in/anonymous')
      .set('Origin', origin)
      .send({});
    expect(second.status).toBe(200);
    otherId = second.body.user.id;
    users.push(otherId);
    for (const [agent, role, label] of [
      [staff, 'COMMAND', 'staff'],
      [citizen, 'CITIZEN', 'citizen'],
    ] as const) {
      const email = `${label}-${fixture}@guest-verification.resq.test`;
      const result = await auth.api.signUpEmail({
        body: { email, password, name: 'Guest verification' },
      });
      users.push(result.user.id);
      await db.user.update({ where: { id: result.user.id }, data: { role } });
      const login = await agent
        .post('/api/auth/sign-in/email')
        .set('Origin', origin)
        .send({ email, password });
      expect(login.status).toBe(200);
      if (role === 'COMMAND') staffId = result.user.id;
      else citizenId = result.user.id;
    }
    const sent = await guest
      .post('/incidents')
      .set('Origin', origin)
      .send(input);
    expect(sent.status).toBe(201);
    incidentId = sent.body.id;
  }, 20000);
  afterAll(async () => {
    await db.emergencyIncident.deleteMany({
      where: { patient: { userId: { in: users } } },
    });
    await db.patient.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  });
  it('creates only a citizen guest without asking for credentials', async () => {
    const user = await db.user.findUniqueOrThrow({ where: { id: guestId } });
    expect(user.role).toBe('CITIZEN');
    expect(user.isAnonymous).toBe(true);
    expect(await db.account.count({ where: { userId: guestId } })).toBe(0);
    expect(oldCookie).toContain('session_token');
  });
  it('stores a real SOS and restores it from the private guest session', async () => {
    const response = await guest.get(`/incidents/${incidentId}`);
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('REQUESTED');
    expect(response.body.description).toBe(input.description);
    expect(response.body.latitude).toBe(input.latitude);
    expect((await guest.get('/api/auth/get-session')).body.user.id).toBe(
      guestId,
    );
    expect(
      (await staff.get('/incidents')).body.some(
        (i: { id: string }) => i.id === incidentId,
      ),
    ).toBe(true);
  });
  it('does not disclose a request to another guest or an unauthenticated reference holder', async () => {
    expect((await other.get(`/incidents/${incidentId}`)).status).toBe(404);
    expect((await request(app).get(`/incidents/${incidentId}`)).status).toBe(
      401,
    );
  });
  it('retries with the same reference without duplicating an SOS', async () => {
    const response = await guest
      .post('/incidents')
      .set('Origin', origin)
      .send(input);
    expect(response.status).toBe(201);
    expect(response.body.id).toBe(incidentId);
    expect(
      await db.emergencyIncident.count({
        where: { requestKey: input.requestKey },
      }),
    ).toBe(1);
    expect(
      (await other.post('/incidents').set('Origin', origin).send(input)).status,
    ).toBe(409);
  });
  it('keeps a repeated guest start idempotent and preserves a registered citizen session', async () => {
    expect(
      (
        await guest
          .post('/api/auth/sign-in/anonymous')
          .set('Origin', origin)
          .send({})
      ).body.user.id,
    ).toBe(guestId);
    const response = await citizen
      .post('/api/auth/sign-in/anonymous')
      .set('Origin', origin)
      .send({});
    expect(response.body.user.id).toBe(citizenId);
    expect(response.body.user.isAnonymous).toBe(false);
  });
  it('never replaces a staff session, including a trailing-slash request', async () => {
    for (const path of [
      '/api/auth/sign-in/anonymous',
      '/api/auth/sign-in/anonymous/',
    ])
      expect(
        (await staff.post(path).set('Origin', origin).send({})).status,
      ).toBe(403);
    expect((await staff.get('/api/auth/get-session')).body.user.id).toBe(
      staffId,
    );
  });
  it('denies guest dispatch, staff portal access and cross-origin session creation', async () => {
    expect(
      (
        await guest
          .post(`/incidents/${incidentId}/assign`)
          .set('Origin', origin)
          .send({})
      ).status,
    ).toBe(403);
    expect((await guest.get('/portals/COMMAND')).status).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/auth/sign-in/anonymous')
          .set('Origin', 'https://untrusted.example')
          .send({})
      ).status,
    ).toBe(403);
  });
  it('does not allow deleting the guest or changing the anonymous flag through profile input', async () => {
    expect(
      (
        await guest
          .post('/api/auth/delete-anonymous-user')
          .set('Origin', origin)
          .send({})
      ).status,
    ).toBe(400);
    await guest
      .post('/api/auth/update-user')
      .set('Origin', origin)
      .send({ isAnonymous: false, role: 'COMMAND' });
    const saved = await db.user.findUniqueOrThrow({ where: { id: guestId } });
    expect(saved.isAnonymous).toBe(true);
    expect(saved.role).toBe('CITIZEN');
  });
  it('rejects expired guest sessions', async () => {
    await db.session.updateMany({
      where: { userId: otherId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect((await other.get('/incidents')).status).toBe(401);
  });
  it('establishes a fresh sign-in after a guest session has expired', async () => {
    const response = await other
      .post('/api/auth/sign-in/email')
      .set('Origin', origin)
      .send({
        email: `citizen-${fixture}@guest-verification.resq.test`,
        password,
      });
    expect(response.status).toBe(200);
    expect((await other.get('/api/auth/get-session')).body.user.id).toBe(
      citizenId,
    );
  });
  it('saves guest history into a citizen account and revokes the old guest session', async () => {
    const response = await guest
      .post('/api/auth/sign-up/email')
      .set('Origin', origin)
      .send({
        email: `saved-${fixture}@guest-verification.resq.test`,
        password,
        name: 'Saved citizen',
        role: 'COMMAND',
      });
    expect(response.status).toBe(200);
    const newId = response.body.user.id;
    users.push(newId);
    expect(response.body.user.role).toBe('CITIZEN');
    expect(response.body.user.isAnonymous).toBe(false);
    const incident = await db.emergencyIncident.findUniqueOrThrow({
      where: { id: incidentId },
      include: { patient: true },
    });
    expect(incident.patient.userId).toBe(newId);
    expect((await guest.get(`/incidents/${incidentId}`)).status).toBe(200);
    expect(
      (await request(app).get('/incidents').set('Cookie', oldCookie)).status,
    ).toBe(401);
    expect(await db.user.findUnique({ where: { id: guestId } })).not.toBeNull();
  });
});
