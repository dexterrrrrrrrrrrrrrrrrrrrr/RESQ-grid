import 'dotenv/config';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  // Signal process groups so npm/watch grandchildren stop too.
  for (const child of children) {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      /* Already stopped. */
    }
  }
  setTimeout(() => {
    for (const child of children) {
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        /* Already stopped. */
      }
    }
    process.exit(code);
  }, 2500);
}
function launch(command, args, persistent = true) {
  const child = spawn(command, args, {
    stdio: 'inherit',
    detached: true,
    env: process.env,
  });
  children.push(child);
  child.on('error', () => {
    console.error(`Could not launch ${command}. Run npm run setup.`);
    stop(1);
  });
  child.on('exit', (code) => {
    if (persistent && !stopping) {
      console.error(`${command} exited (${code}); stopping workspace.`);
      stop(1);
    }
  });
  return child;
}
function portFree(port) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', () =>
      reject(
        new Error(`Port ${port} is occupied; stop the existing service first.`),
      ),
    );
    server.listen(port, '127.0.0.1', () => server.close(resolve));
  });
}
async function waitForDatabase() {
  for (let i = 0; i < 60; i++) {
    if (stopping) throw new Error('Startup cancelled.');
    const connected = await new Promise((resolve) => {
      const socket = net.createConnection({ host: '127.0.0.1', port: 5432 });
      socket.setTimeout(500);
      socket.on('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.on('error', () => resolve(false));
      socket.on('timeout', () => {
        socket.destroy();
        resolve(false);
      });
    });
    if (connected) return;
    await delay(500);
  }
  throw new Error('PostgreSQL startup timed out.');
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
try {
  if (!process.env.DATABASE_URL)
    throw new Error('Missing DATABASE_URL. Run npm run setup.');
  if (process.env.API_PORT && process.env.API_PORT !== '4000')
    throw new Error('The Vite proxy expects API_PORT=4000.');
  for (const port of [
    5173,
    4000,
    8000,
    ...(process.env.LOCAL_DATABASE === '1' ? [5432] : []),
  ])
    await portFree(port);
  if (process.env.LOCAL_DATABASE === '1') {
    launch(process.execPath, ['scripts/database.mjs']);
    await waitForDatabase();
  }
  const assets = launch(process.execPath, ['scripts/report-assets.mjs'], false);
  if ((await new Promise((resolve) => assets.on('exit', resolve))) !== 0)
    throw new Error('Report reader assets could not be prepared.');
  const migration = launch('npm', ['run', 'db:migrate'], false);
  const migrationCode = await new Promise((resolve) =>
    migration.on('exit', resolve),
  );
  if (migrationCode !== 0) throw new Error('Database migrations failed.');
  launch('.venv/bin/python', [
    '-m',
    'uvicorn',
    'app.main:app',
    '--app-dir',
    'services/intelligence',
    '--host',
    '127.0.0.1',
    '--port',
    '8000',
  ]);
  launch('npm', ['run', 'dev', '-w', '@resq/api']);
  launch('npm', [
    'run',
    process.env.RESQ_PREVIEW === '1' ? 'preview' : 'dev',
    '-w',
    '@resq/web',
  ]);
  console.log(
    `Starting RESQ Grid at ${process.env.RESQ_LAN_IP ? process.env.WEB_ORIGIN : 'http://localhost:5173'}. Ctrl+C stops all services.`,
  );
} catch (error) {
  console.error(error.message);
  stop(1);
}
