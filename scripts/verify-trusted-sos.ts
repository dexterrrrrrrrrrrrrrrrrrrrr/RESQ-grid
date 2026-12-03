import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { createDatabase } from '../apps/api/src/database.js';
const origin = process.env.WEB_ORIGIN ?? 'http://localhost:5173';
const db = createDatabase();
let userId: string | undefined;
let cookie = '';
async function call(path: string, body: unknown, authenticated = true) {
  const response = await fetch(`${origin}/api${path}`, {
    method: 'POST',
    headers: {
      Origin: origin,
      'Content-Type': 'application/json',
      ...(authenticated ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(65000),
  });
  const result = await response.json();
  return { status: response.status, data: result };
}
try {
  for (let attempt = 0; attempt < 20; attempt++) {
    const healthy = await fetch(`${origin}/api/health`, {
      signal: AbortSignal.timeout(2000),
    })
      .then((r) => r.ok)
      .catch(() => false);
    if (healthy) break;
    if (attempt === 19)
      throw new Error('The website/API did not become ready for verification.');
    await delay(500);
  }
  const signup = await fetch(`${origin}/api/auth/sign-in/anonymous`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(signup.status, 200);
  userId = (await signup.json()).user.id;
  cookie = signup.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
  const cases = [
    { language: 'hi-IN', text: 'मुझे मदद चाहिए। मैं बस स्टॉप के पास हूँ।' },
    { language: 'kn-IN', text: 'ನನಗೆ ಸಹಾಯ ಬೇಕು. ನಾನು ಬಸ್ ನಿಲ್ದಾಣದ ಬಳಿ ಇದ್ದೇನೆ.' },
    { language: 'hi-IN', text: 'मुझे सांस लेने में दिक्कत नहीं है। 2 लोग घायल हैं।' },
    { language: 'kn-IN', text: 'ನನಗೆ ಉಸಿರಾಟದ ತೊಂದರೆ ಇಲ್ಲ. 2 ಜನರಿಗೆ ಗಾಯವಾಗಿದೆ.' },
  ];
  let english = '';
  for (const item of cases) {
    const result = await call('/sos/translate', item);
    assert.equal(
      result.status,
      200,
      `Local translation failed (${item.language}): ${result.data.message}`,
    );
    if (cases.indexOf(item) < 2) {
      assert.match(result.data.english, /help|assistance/i);
      assert.match(
        result.data.english,
        /(?:near|close to|by|at)\b.*bus|bus.*(?:near|close to|by|at)\b/i,
      );
      assert.match(result.data.english, /stop|station|stand/i);
    } else {
      assert.match(result.data.english, /\b(?:no|not|don't|do not)\b/i);
      assert.match(result.data.english, /breath/i);
      assert.match(result.data.english, /\b(?:2|two)\b/i);
      assert.match(result.data.english, /injur|hurt/i);
    }
    if (item === cases[1]) english = result.data.english;
    console.log(
      `PASS: actual local model translated the supplied ${item.language} verification text: ${result.data.english}`,
    );
    if (item !== cases.at(-1)) await delay(10500);
  }
  const made = await call('/incidents', {
    requestKey: randomUUID(),
    description: cases[1].text,
    sourceLanguage: 'kn-IN',
    englishTranslation: english,
    location: 'Supplied verification point — no real assistance requested',
    latitude: 12.9,
    longitude: 77.6,
  });
  assert.equal(made.status, 201);
  assert.equal(made.data.description, cases[1].text);
  assert.equal(made.data.englishTranslation, english);
  const id = made.data.id;
  const shared = await call(`/incidents/${id}/tracking-links`, { hours: 1 });
  assert.equal(shared.status, 201);
  const view = await call(
    '/tracking/view',
    { token: shared.data.token },
    false,
  );
  assert.equal(view.status, 200);
  assert.equal(view.data.status, 'REQUESTED');
  assert(!JSON.stringify(view.data).includes(cases[1].text));
  assert(!('latitude' in view.data));
  await db.emergencyIncident.update({
    where: { id },
    data: { status: 'CANCELLED' },
  });
  const changed = await call(
    '/tracking/view',
    { token: shared.data.token },
    false,
  );
  assert.equal(changed.data.status, 'CANCELLED');
  assert.equal(
    (await call(`/incidents/${id}/tracking-links/${shared.data.id}/revoke`, {}))
      .status,
    200,
  );
  assert.equal(
    (await call('/tracking/view', { token: shared.data.token }, false)).status,
    404,
  );
  console.log(
    'PASS: real proxy/API/database stored the original Kannada and English version, delivered restricted signed-out tracking, reflected status changes, and refused a revoked token.',
  );
} finally {
  if (userId) {
    await db.emergencyIncident.deleteMany({ where: { patient: { userId } } });
    await db.patient.deleteMany({ where: { userId } });
    await db.user.deleteMany({ where: { id: userId } });
  }
  await db.$disconnect();
}
