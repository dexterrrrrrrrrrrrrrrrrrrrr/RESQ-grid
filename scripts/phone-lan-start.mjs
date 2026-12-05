import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { X509Certificate } from 'node:crypto';
import { createSecureContext } from 'node:tls';
import { spawn } from 'node:child_process';
import { privateLanIp } from './lan-config.mjs';
try {
  const profile = JSON.parse(
    await readFile('.local/phone-tls/profile.json', 'utf8'),
  );
  const ip = privateLanIp(profile.ip);
  if (
    !Object.values(networkInterfaces())
      .flat()
      .some((i) => i?.address === ip && !i.internal)
  )
    throw new Error(
      'The prepared Wi-Fi address changed. Prepare a new certificate before continuing.',
    );
  const cert = await readFile('.local/phone-tls/server.pem');
  const key = await readFile('.local/phone-tls/server.key');
  const certificate = new X509Certificate(cert);
  if (!certificate.checkIP(ip) || Date.parse(certificate.validTo) <= Date.now())
    throw new Error(
      'The certificate is expired or does not match this Mac address.',
    );
  createSecureContext({ cert, key });
  const origin = `https://${ip}:5173`;
  console.log(
    `Starting PRIVATE WI-FI access at ${origin}. Devices on this network can reach SOS and sign-in; staff records still require authorization. No public tunnel is created.`,
  );
  const child = spawn(process.execPath, ['scripts/dev.mjs'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      WEB_ORIGIN: origin,
      RESQ_LAN_IP: ip,
      RESQ_PREVIEW: '1',
    },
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
  console.error(`No phone listener started: ${error.message}`);
  process.exitCode = 1;
}
