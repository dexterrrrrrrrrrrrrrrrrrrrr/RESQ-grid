import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { createDatabase } from '../apps/api/src/database.js';
import { ReportDocumentSchema } from '@resq/shared';
const db = createDatabase(),
  origin = process.env.WEB_ORIGIN ?? 'http://localhost:5173';
const ids: string[] = [];
const text =
  'LAB REPORT - Verification only\nHemoglobin 10.5 g/dL Reference 12.0 - 16.0\nGlucose 92 mg/dL Reference 70 - 99\nPlatelets 250 x10^9/L Reference 150 - 400';
async function account(role = 'CITIZEN') {
  const email = `reports-${randomUUID()}@verification.resq.test`,
    password = randomBytes(24).toString('base64url');
  const response = await fetch(`${origin}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, name: 'QA report verification' }),
  });
  assert.equal(response.status, 200);
  const { user } = await response.json();
  ids.push(user.id);
  if (role !== 'CITIZEN')
    await db.user.update({
      where: { id: user.id },
      data: { role: 'HOSPITAL' },
    });
  const login = await fetch(`${origin}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
  return (
    path: string,
    body?: unknown,
    method = body === undefined ? 'GET' : 'POST',
  ) =>
    fetch(`${origin}/api${path}`, {
      method,
      headers: {
        Cookie: cookie,
        Origin: origin,
        'Content-Type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(100000),
    });
}
try {
  const owner = await account(),
    other = await account(),
    staff = await account('HOSPITAL');
  assert.equal((await fetch(`${origin}/api/reports`)).status, 401);
  assert.equal((await staff('/reports')).status, 403);
  assert.equal(
    (
      await owner('/reports/analyze', {
        title: 'QA report',
        text,
        consent: false,
        save: true,
      })
    ).status,
    400,
  );
  assert.equal(
    await db.medicalReport.count({ where: { ownerId: { in: ids } } }),
    0,
  );
  const response = await owner('/reports/analyze', {
    title: 'QA report - no patient data',
    text,
    consent: true,
    save: true,
  });
  const raw = await response.json();
  assert.equal(response.status, 201, raw.message);
  const report = ReportDocumentSchema.parse(raw);
  assert(report.id);
  const byName = (name: string) =>
    report.analysis.findings.find((f) => f.test.toLowerCase() === name);
  assert.equal(byName('hemoglobin')?.comparison, 'BELOW');
  assert.equal(byName('glucose')?.comparison, 'WITHIN');
  for (const finding of report.analysis.findings)
    assert(text.includes(finding.quote));
  assert.equal((await owner(`/reports/${report.id}`)).status, 200);
  const list = await (await owner('/reports')).json();
  assert(list.some((r: { id: string }) => r.id === report.id));
  assert(!JSON.stringify(list).includes('Hemoglobin'));
  assert.equal((await other(`/reports/${report.id}`)).status, 404);
  assert.equal(
    (await other(`/reports/${report.id}`, undefined, 'DELETE')).status,
    404,
  );
  assert.equal(
    (await owner(`/reports/${report.id}`, undefined, 'DELETE')).status,
    204,
  );
  assert.equal((await owner(`/reports/${report.id}`)).status, 404);
  const transientResponse = await other('/reports/analyze', {
    title: 'Unsaved verification report',
    text,
    consent: true,
    save: false,
  });
  const transientRaw = await transientResponse.json();
  assert.equal(transientResponse.status, 200, transientRaw.message);
  assert.equal(ReportDocumentSchema.parse(transientRaw).id, null);
  assert.equal(
    await db.medicalReport.count({ where: { ownerId: { in: ids } } }),
    0,
  );
  console.log(
    'PASS: actual local Nemotron extraction, source quotes, printed-range comparison, unsaved analysis with zero stored records, authenticated saving/list/reopen/delete, cross-account read/delete denial, staff denial, missing-session denial and consent rejection. Synthetic lab text only; all fixtures removed.',
  );
} finally {
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
}
