import 'dotenv/config';
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import request from 'supertest';
import { randomBytes, randomUUID } from 'node:crypto';
import { createDatabase } from '../apps/api/src/database.js';
import { createAuth } from '../apps/api/src/auth.js';
import { createApp } from '../apps/api/src/app.js';
import { RoleSchema } from '../packages/shared/src/index.js';

const enabled = process.env.RUN_DB_TESTS === '1';
describe.skipIf(!enabled)(
  'PostgreSQL authentication and role boundaries',
  () => {
    const db = createDatabase();
    const auth = createAuth(
      db,
      process.env.BETTER_AUTH_SECRET!,
      'http://localhost:5173',
    );
    const app = createApp(
      {
        checkDatabase: async () => {
          await db.$queryRaw`SELECT 1`;
        },
        checkIntelligence: async () => {},
      },
      'http://localhost:5173',
      auth,
    );
    const fixture = randomUUID();
    const password = randomBytes(24).toString('base64url');
    const emails = RoleSchema.options.map(
      (role) => `${role.toLowerCase()}-${fixture}@auth-test.resq.test`,
    );
    const created: string[] = [];
    const origin = 'http://localhost:5173';
    beforeAll(async () => {
      for (let i = 0; i < RoleSchema.options.length; i++) {
        const result = await auth.api.signUpEmail({
          body: { name: 'Verification User', email: emails[i], password },
        });
        created.push(result.user.id);
        await db.user.update({
          where: { id: result.user.id },
          data: { role: RoleSchema.options[i] },
        });
        await db.session.deleteMany({ where: { userId: result.user.id } });
      }
    }, 20000);
    afterAll(async () => {
      await db.user.deleteMany({
        where: {
          OR: [
            { id: { in: created } },
            { email: { endsWith: `${fixture}@auth-test.resq.test` } },
          ],
        },
      });
      await db.$disconnect();
    });
    it('denies unauthenticated portal requests', async () => {
      for (const role of RoleSchema.options)
        expect((await request(app).get(`/portals/${role}`)).status).toBe(401);
    });
    it.each(RoleSchema.options)(
      '%s can access only its own portal and logout invalidates its session',
      async (role) => {
        const agent = request.agent(app);
        const email = emails[RoleSchema.options.indexOf(role)];
        const login = await agent
          .post('/api/auth/sign-in/email')
          .set('Origin', origin)
          .send({ email, password });
        expect(login.status).toBe(200);
        expect(login.body.user.role).toBe(role);
        expect(login.headers['set-cookie'].join(';')).toMatch(/httponly/i);
        expect(login.headers['set-cookie'].join(';')).toMatch(/samesite=lax/i);
        expect(JSON.stringify(login.body.user)).not.toContain(password);
        const cookies = login.headers['set-cookie']
          .map((c: string) => c.split(';')[0])
          .join('; ');
        for (const target of RoleSchema.options)
          expect((await agent.get(`/portals/${target}`)).status).toBe(
            target === role ? 200 : 403,
          );
        const restored = await request(app)
          .get('/api/auth/get-session')
          .set('Cookie', cookies);
        expect(restored.body.user.role).toBe(role);
        const account = await db.account.findFirstOrThrow({
          where: { userId: login.body.user.id, providerId: 'credential' },
        });
        expect(account.password).not.toBe(password);
        expect(account.password!.length).toBeGreaterThan(60);
        expect(
          (
            await agent
              .post('/api/auth/sign-out')
              .set('Origin', origin)
              .send({})
          ).status,
        ).toBe(200);
        expect(
          (await request(app).get(`/portals/${role}`).set('Cookie', cookies))
            .status,
        ).toBe(401);
      },
    );
    it('rejects expired database sessions', async () => {
      const agent = request.agent(app);
      const login = await agent
        .post('/api/auth/sign-in/email')
        .set('Origin', origin)
        .send({ email: emails[0], password });
      expect(login.status).toBe(200);
      await db.session.updateMany({
        where: { userId: login.body.user.id },
        data: { expiresAt: new Date(Date.now() - 60000) },
      });
      expect((await agent.get('/portals/CITIZEN')).status).toBe(401);
    });
    it('public signup never grants a requested privileged role', async () => {
      const email = `signup-${fixture}@auth-test.resq.test`;
      const result = await request(app)
        .post('/api/auth/sign-up/email')
        .set('Origin', origin)
        .send({ name: 'New Citizen', email, password, role: 'COMMAND' });
      expect([200, 400]).toContain(result.status);
      const user = await db.user.findUnique({ where: { email } });
      if (user) {
        created.push(user.id);
        expect(user.role).toBe('CITIZEN');
      }
    });
    it('creates a citizen through public registration and updates its name', async () => {
      const agent = request.agent(app);
      const email = `citizen-signup-${fixture}@auth-test.resq.test`;
      const signup = await agent
        .post('/api/auth/sign-up/email')
        .set('Origin', origin)
        .send({ name: 'New Citizen', email, password });
      expect(signup.status).toBe(200);
      created.push(signup.body.user.id);
      expect(signup.body.user.role).toBe('CITIZEN');
      const update = await agent
        .post('/api/auth/update-user')
        .set('Origin', origin)
        .send({ name: 'Updated Citizen', role: 'HOSPITAL' });
      expect([200, 400]).toContain(update.status);
      const user = await db.user.findUniqueOrThrow({
        where: { id: signup.body.user.id },
      });
      expect(user.role).toBe('CITIZEN');
      const validUpdate = await agent
        .post('/api/auth/update-user')
        .set('Origin', origin)
        .send({ name: 'Updated Citizen' });
      expect(validUpdate.status).toBe(200);
      expect(
        (await db.user.findUniqueOrThrow({ where: { id: user.id } })).name,
      ).toBe('Updated Citizen');
    });
    it('rejects cross-origin signup and short passwords', async () => {
      const email = `invalid-${fixture}@auth-test.resq.test`;
      const cross = await request(app)
        .post('/api/auth/sign-up/email')
        .set('Origin', 'https://untrusted.example')
        .send({ name: 'Test Citizen', email, password });
      expect(cross.status).toBe(403);
      const short = await request(app)
        .post('/api/auth/sign-up/email')
        .set('Origin', origin)
        .send({ name: 'Test Citizen', email, password: 'short' });
      expect(short.status).toBe(400);
      expect(await db.user.findUnique({ where: { email } })).toBeNull();
    });
    it('wrong passwords do not authenticate', async () => {
      const result = await request(app)
        .post('/api/auth/sign-in/email')
        .set('Origin', origin)
        .send({ email: emails[0], password: 'incorrect-password' });
      expect(result.status).toBe(401);
      expect(result.body.user).toBeUndefined();
    });
    it('throttles repeated sign-in attempts', async () => {
      let status = 0;
      for (let i = 0; i < 12 && status !== 429; i++) {
        status = (
          await request(app)
            .post('/api/auth/sign-in/email')
            .set('Origin', origin)
            .set('x-resq-client-ip', randomUUID())
            .send({ email: emails[0], password: 'incorrect-password' })
        ).status;
      }
      expect(status).toBe(429);
    });
  },
);
