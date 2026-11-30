import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { createDatabase } from '../apps/api/src/database.js';
import { SosAssistResultSchema } from '@resq/shared';
const db = createDatabase();
const origin = process.env.WEB_ORIGIN ?? 'http://localhost:5173';
let userId: string | undefined;
try {
  const signup = await fetch(`${origin}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: `voice-${randomUUID()}@verification.resq.test`,
      password: randomBytes(24).toString('base64url'),
      name: 'Voice verification',
    }),
  });
  assert.equal(signup.status, 200, 'Verification account signup failed');
  const account = await signup.json();
  userId = account.user.id;
  const cookie = signup.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
  const headers = {
    Cookie: cookie,
    Origin: origin,
    'Content-Type': 'application/json',
  };
  const status = await fetch(`${origin}/api/sos/assist/status`, { headers });
  assert.equal(status.status, 200);
  assert.equal(
    (await status.json()).available,
    true,
    'Install/start the local model first',
  );
  const before = await db.emergencyIncident.count({
    where: { patient: { userId } },
  });
  const transcript =
    'A cyclist fell near Central Library. Their bicycle is blocking the entrance.';
  const started = Date.now();
  const response = await fetch(`${origin}/api/sos/assist`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ transcript, hasLocation: false }),
    signal: AbortSignal.timeout(65000),
  });
  const data = await response.json();
  assert.equal(response.status, 200, data.message);
  const draft = SosAssistResultSchema.parse(data);
  assert.equal(draft.source, 'LOCAL_MODEL');
  assert.match(draft.description, /cyclist/i);
  assert.equal(
    await db.emergencyIncident.count({ where: { patient: { userId } } }),
    before,
  );
  console.log(
    JSON.stringify({
      result: 'PASS',
      model: draft.model,
      seconds: (Date.now() - started) / 1000,
      draft: draft.description,
      landmark: draft.locationHint,
      incidentsCreated: 0,
    }),
  );
} finally {
  if (userId) await db.user.delete({ where: { id: userId } });
  await db.$disconnect();
}
