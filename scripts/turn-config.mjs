import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import net from 'node:net';
const publicIp = process.env.TURN_PUBLIC_IP;
if (!publicIp || net.isIP(publicIp) !== 4) {
  console.error(
    'Set TURN_PUBLIC_IP to the IPv4 address of your own reachable relay host. This generates configuration only; it does not open ports or expose your computer.',
  );
  process.exit(1);
}
const secret = process.env.TURN_SECRET || randomBytes(48).toString('hex');
if (!process.env.TURN_SECRET)
  appendFileSync('.env', `\nTURN_SECRET=${secret}\n`, { mode: 0o600 });
if (!process.env.TURN_URL)
  appendFileSync(
    '.env',
    `\nTURN_URL=turn:${publicIp}:3478?transport=udp,turn:${publicIp}:3478?transport=tcp\n`,
    { mode: 0o600 },
  );
mkdirSync('.local', { recursive: true });
writeFileSync(
  '.local/turnserver.conf',
  `listening-port=3478\nfingerprint\nuse-auth-secret\nstatic-auth-secret=${secret}\nrealm=resq-grid\nexternal-ip=${publicIp}\nmin-port=49160\nmax-port=49200\nno-cli\nno-multicast-peers\nno-loopback-peers\nno-tcp-relay\nno-tls\nno-dtls\nuser-quota=4\ntotal-quota=40\n`,
  { mode: 0o600 },
);
console.log(
  'Private coturn configuration generated at .local/turnserver.conf. Run it on your own reachable host with coturn (free software). Restart the API after setting TURN_URL and TURN_SECRET. No relay was started or publicly exposed.',
);
