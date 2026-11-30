import 'dotenv/config';
import { createDatabase } from '../apps/api/src/database.js';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
const db = createDatabase();
const mode = process.argv[2] ?? '--roundtrip';
const markerFile = '.local/persistence-marker.json';
try {
  if (mode === '--write') {
    const id = `verification-${randomUUID()}`;
    await db.foundationCheck.create({ data: { id } });
    mkdirSync('.local', { recursive: true });
    writeFileSync(markerFile, JSON.stringify({ id }), {
      mode: 0o600,
      flag: 'wx',
    });
    console.log(
      'PASS: marker persisted. Restart the workspace, then run npm run db:check -- --read.',
    );
  } else if (mode === '--read') {
    const { id } = JSON.parse(readFileSync(markerFile, 'utf8')) as {
      id: string;
    };
    if (!id.startsWith('verification-'))
      throw new Error('Invalid verification marker');
    await db.foundationCheck.findUniqueOrThrow({ where: { id } });
    await db.foundationCheck.delete({ where: { id } });
    unlinkSync(markerFile);
    console.log(
      'PASS: PostgreSQL marker survived full service restart; marker cleaned up.',
    );
  } else if (mode === '--roundtrip') {
    const id = `verification-${randomUUID()}`;
    await db.foundationCheck.create({ data: { id } });
    try {
      await db.$disconnect();
      await db.$connect();
      const row = await db.foundationCheck.findUniqueOrThrow({ where: { id } });
      if (row.id !== id) throw new Error('Persistence mismatch');
      console.log('PASS: Prisma PostgreSQL write, reconnect, read and cleanup');
    } finally {
      await db.foundationCheck.deleteMany({ where: { id } });
    }
  } else {
    throw new Error('Use --write, --read or no argument.');
  }
} finally {
  await db.$disconnect();
}
