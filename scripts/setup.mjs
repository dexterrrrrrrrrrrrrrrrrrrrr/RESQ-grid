import {
  existsSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  appendFileSync,
} from 'node:fs';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('..', import.meta.url));
process.chdir(root);
function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.status !== 0) {
    console.error(`Setup failed: ${command}`);
    process.exit(1);
  }
}
mkdirSync('.local', { recursive: true });
if (!existsSync('.env')) {
  const password = randomBytes(24).toString('hex');
  writeFileSync(
    '.env',
    `DATABASE_URL=postgresql://resq_local:${password}@127.0.0.1:5432/resq_practice?connect_timeout=3&pool_timeout=3\nLOCAL_DATABASE=1\nAPI_PORT=4000\nWEB_ORIGIN=http://localhost:5173\nINTELLIGENCE_URL=http://127.0.0.1:8000\n`,
    { mode: 0o600, flag: 'wx' },
  );
  console.log('Created private local configuration with a random password.');
}
if (!/^BETTER_AUTH_SECRET=.+$/m.test(readFileSync('.env', 'utf8'))) {
  appendFileSync(
    '.env',
    `\nBETTER_AUTH_SECRET=${randomBytes(48).toString('hex')}\n`,
    { mode: 0o600 },
  );
  console.log('Created private authentication signing secret.');
}
if (!/^INTELLIGENCE_TOKEN=.+$/m.test(readFileSync('.env', 'utf8'))) {
  appendFileSync(
    '.env',
    `\nINTELLIGENCE_TOKEN=${randomBytes(48).toString('hex')}\n`,
    { mode: 0o600 },
  );
}
if (!existsSync('.venv/bin/python')) {
  const candidates = [
    process.env.RESQ_PYTHON,
    '/opt/homebrew/opt/python@3.12/bin/python3.12',
    'python3.12',
    'python3.11',
    'python3',
  ].filter(Boolean);
  const python = candidates.find(
    (candidate) =>
      spawnSync(candidate, [
        '-c',
        'import sys; sys.exit(0 if sys.version_info >= (3,11) else 1)',
      ]).status === 0,
  );
  if (!python) {
    console.error('Python 3.11+ required. Install Python or set RESQ_PYTHON.');
    process.exit(1);
  }
  run(python, ['-m', 'venv', '.venv']);
}
run(path.join(root, '.venv/bin/python'), [
  '-m',
  'pip',
  'install',
  '--disable-pip-version-check',
  '--cache-dir',
  '.local/pip-cache',
  '-r',
  'services/intelligence/requirements.lock.txt',
]);
run('npm', ['run', 'db:generate']);
console.log('Setup complete. Run npm run dev. Existing .env was preserved.');
