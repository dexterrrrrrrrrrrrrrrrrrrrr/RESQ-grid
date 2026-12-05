import { spawn } from 'node:child_process';
import { phoneOrigin } from './phone-config.mjs';
try {
  const origin = phoneOrigin(process.env.RESQ_PHONE_ORIGIN);
  console.log(
    'Starting loopback-only services. This command does not create a tunnel or public access.',
  );
  const child = spawn(process.execPath, ['scripts/dev.mjs'], {
    stdio: 'inherit',
    env: { ...process.env, WEB_ORIGIN: origin, RESQ_PREVIEW: '1' },
  });
  child.on('error', (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
  child.on('exit', (code) => {
    process.exitCode = code ?? 1;
  });
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.on(signal, () => child.kill(signal));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
