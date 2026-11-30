import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../apps/api/src/app.js';
import { HealthSchema, PortSchema } from '../packages/shared/src/index.js';
const pass = async () => {};
const fail = async () => {
  throw new Error('sensitive connection details');
};
describe('Foundation contracts', () => {
  it('rejects malformed health and invalid ports', () => {
    expect(
      HealthSchema.safeParse({ service: 'api', status: 'maybe', phase: 1 })
        .success,
    ).toBe(false);
    expect(PortSchema.safeParse('0').success).toBe(false);
    expect(PortSchema.safeParse('65536').success).toBe(false);
    expect(PortSchema.parse('4000')).toBe(4000);
  });
  it('liveness works independently of database availability', async () => {
    const res = await request(
      createApp({ checkDatabase: fail, checkIntelligence: fail }),
    ).get('/health');
    expect(res.status).toBe(200);
    expect(HealthSchema.parse(res.body).service).toBe('api');
  });
  it.each([
    [pass, pass, 200, true, true],
    [fail, pass, 503, false, true],
    [pass, fail, 503, true, false],
    [fail, fail, 503, false, false],
  ] as const)(
    'reports readiness accurately',
    async (database, intelligence, code, db, ai) => {
      const res = await request(
        createApp({ checkDatabase: database, checkIntelligence: intelligence }),
      ).get('/ready');
      expect(res.status).toBe(code);
      expect(res.body).toEqual({
        status: code === 200 ? 'ready' : 'not_ready',
        checks: { database: db, intelligence: ai },
      });
      expect(res.text).not.toContain('sensitive');
    },
  );
  it('allows the configured browser origin only', async () => {
    const app = createApp({ checkDatabase: pass, checkIntelligence: pass });
    const res = await request(app)
      .get('/health')
      .set('Origin', 'https://other.example');
    expect(res.headers['access-control-allow-origin']).toBe(
      'http://localhost:5173',
    );
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
  it('returns 404 for unimplemented routes', async () => {
    const res = await request(
      createApp({ checkDatabase: pass, checkIntelligence: pass }),
    ).post('/sos');
    expect(res.status).toBe(404);
  });
});
