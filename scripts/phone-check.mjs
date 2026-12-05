import 'dotenv/config';
import { access } from 'node:fs/promises';
import { phoneOrigin } from './phone-config.mjs';
console.log(
  'Private phone-testing check. This command never opens a tunnel or starts a listener.',
);
try {
  if (process.env.RESQ_PHONE_ORIGIN) {
    const origin = phoneOrigin(process.env.RESQ_PHONE_ORIGIN);
    console.log(`Prepared canonical address: ${origin}`);
    console.log(
      'phone:preview uses this address for authentication and an exact browser hostname allowance. It still listens only on this Mac.',
    );
  } else
    console.log(
      'No phone HTTPS address selected. Localhost on a phone points to that phone, not this Mac.',
    );
  await access('apps/web/dist/manifest.webmanifest');
  await access('apps/web/dist/icon-192.png');
  await access('apps/web/dist/icon-512.png');
  console.log('PASS: installable web-app assets are built.');
  const ready = await fetch('http://127.0.0.1:5173/api/ready', {
    signal: AbortSignal.timeout(6000),
  });
  const data = await ready.json();
  if (
    !ready.ok ||
    data.status !== 'ready' ||
    !data.checks?.database ||
    !data.checks?.intelligence
  )
    throw new Error(
      'Local services are not ready. Run the existing local supervisor first.',
    );
  console.log(
    'PASS: local website proxy, database and intelligence service are ready.',
  );
  console.log(
    process.env.TURN_URL && process.env.TURN_SECRET
      ? 'TURN configuration exists; reachability and two-device media still need testing.'
      : 'No TURN relay configured. Calls across restrictive mobile networks remain unverified.',
  );
  console.log(
    'Private setup only: no public address, certificate, tunnel or relay was provisioned.',
  );
} catch (error) {
  console.error(`CHECK BLOCKED: ${error.message}`);
  process.exitCode = 1;
}
