import 'dotenv/config';
import { createDatabase } from '../apps/api/src/database.js';
import { createAuth } from '../apps/api/src/auth.js';
import { RoleSchema } from '@resq/shared';
import { randomBytes } from 'node:crypto';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
const db = createDatabase();
const file = '.local/demo-accounts.json';
const names = {
  CITIZEN: 'Alex Morgan',
  AMBULANCE: 'Jordan Lee',
  HOSPITAL: 'Dr. Sam Taylor',
  COMMAND: 'Casey Brooks',
};
const saved: { role: string; email: string; password: string }[] = existsSync(
  file,
)
  ? JSON.parse(readFileSync(file, 'utf8'))
  : [];
const auth = createAuth(
  db,
  process.env.BETTER_AUTH_SECRET!,
  process.env.WEB_ORIGIN ?? 'http://localhost:5173',
);
try {
  for (const role of RoleSchema.options) {
    const email = `${role.toLowerCase()}@demo.resq.test`;
    const existing = await db.user.findUnique({ where: { email } });
    if (existing) {
      console.log(`${role}: existing account preserved.`);
      continue;
    }
    const password = randomBytes(18).toString('base64url');
    const result = await auth.api.signUpEmail({
      body: { name: names[role], email, password },
    });
    await db.user.update({ where: { id: result.user.id }, data: { role } });
    // Seed API signup creates a session. Revoke it; users must sign in themselves.
    await db.session.deleteMany({ where: { userId: result.user.id } });
    saved.push({ role, email, password });
    console.log(`${role}: synthetic account created.`);
  }
  mkdirSync('.local', { recursive: true });
  writeFileSync(file, JSON.stringify(saved, null, 2) + '\n', { mode: 0o600 });
  writeFileSync(
    '.local/DEMO_ACCOUNTS.md',
    '# Local demo accounts\n\nSynthetic accounts for this local installation only. Keep these generated passwords private.\n\n| Workspace | Email | Password |\n| --- | --- | --- |\n' +
      saved
        .map((a) => `| ${a.role} | ${a.email} | ${a.password} |`)
        .join('\n') +
      '\n',
    { mode: 0o600 },
  );
  console.log(
    'Credentials saved privately to .local/DEMO_ACCOUNTS.md. No passwords were printed or committed.',
  );
} finally {
  await db.$disconnect();
}
