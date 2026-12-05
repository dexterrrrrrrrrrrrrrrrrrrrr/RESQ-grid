import 'dotenv/config';
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
process.umask(0o077);
const privateTemp = path.resolve('.local/tmp');
mkdirSync(privateTemp, { recursive: true, mode: 0o700 });
process.env.TMPDIR = privateTemp;
const url = new URL(process.env.DATABASE_URL || '');
if (
  url.hostname !== '127.0.0.1' ||
  url.port !== '5432' ||
  url.pathname !== '/resq_practice'
) {
  throw new Error(
    'Local runner requires 127.0.0.1:5432/resq_practice. For external PostgreSQL set LOCAL_DATABASE=0.',
  );
}
const databaseDir = path.resolve('.local/postgres');
const socketDir = path.resolve('.local/socket');
mkdirSync(socketDir, { recursive: true, mode: 0o700 });
const pg = new EmbeddedPostgres({
  databaseDir,
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  port: 5432,
  persistent: true,
  authMethod: 'scram-sha-256',
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  postgresFlags: ['-h', '127.0.0.1', '-k', socketDir],
  onLog: () => {},
  onError: () => {},
});
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  try {
    await pg.stop();
    process.exit(0);
  } catch {
    process.exit(1);
  }
}
try {
  if (!existsSync(path.join(databaseDir, 'PG_VERSION'))) await pg.initialise();
  await pg.start();
  const client = pg.getPgClient();
  await client.connect();
  const result = await client.query(
    'SELECT 1 FROM pg_database WHERE datname = $1',
    ['resq_practice'],
  );
  await client.end();
  if (result.rowCount === 0) await pg.createDatabase('resq_practice');
  console.log('PostgreSQL listening on 127.0.0.1:5432 (project-local data).');
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
} catch {
  console.error(
    'Local PostgreSQL failed. Check port 5432 and .local/postgres permissions; no data was reset.',
  );
  try {
    await pg.stop();
  } catch {
    /* May have failed before startup. */
  }
  process.exit(1);
}
