import { randomUUID } from 'node:crypto';
import { hashPassword } from 'better-auth/crypto';
import { z } from 'zod';
import type { createDatabase } from './database.js';

// Server-owner configuration only. No public route or email-based auto-grant.
export async function bootstrapOwner(
  db: ReturnType<typeof createDatabase>,
  env: Record<string, string | undefined> = process.env,
) {
  if (env.BOOTSTRAP_COMMAND_OWNER !== '1') return 'disabled';
  const parsed = z
    .object({
      email: z
        .string()
        .trim()
        .email()
        .transform((value) => value.toLowerCase()),
      password: z.string().min(12).max(128),
    })
    .safeParse({
      email: env.BOOTSTRAP_OWNER_EMAIL,
      password: env.BOOTSTRAP_OWNER_PASSWORD,
    });
  if (!parsed.success)
    throw new Error('Invalid private owner setup configuration.');
  const password = await hashPassword(parsed.data.password);
  return db.$transaction(async (tx) => {
    // Serialize concurrent startup attempts; stop forever once a command owner exists.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(734921806)::text`;
    if (
      await tx.user.findFirst({
        where: { role: 'COMMAND' },
        select: { id: true },
      })
    )
      return 'already-configured';
    const user = await tx.user.upsert({
      where: { email: parsed.data.email },
      create: {
        id: randomUUID(),
        email: parsed.data.email,
        name: 'Command Center owner',
        role: 'COMMAND',
      },
      update: { role: 'COMMAND', isAnonymous: false },
    });
    await tx.account.upsert({
      where: {
        providerId_accountId: { providerId: 'credential', accountId: user.id },
      },
      create: {
        id: randomUUID(),
        userId: user.id,
        accountId: user.id,
        providerId: 'credential',
        password,
      },
      update: { password },
    });
    await tx.session.deleteMany({ where: { userId: user.id } });
    return 'created';
  });
}
