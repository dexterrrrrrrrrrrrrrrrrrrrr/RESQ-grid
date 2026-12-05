import { networkInterfaces } from 'node:os';
import { mkdir, writeFile, chmod, mkdtemp, rm, rename } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { privateLanIp } from './lan-config.mjs';
// Preparation creates local certificate files only. It never opens a listener or installs trust.
let temporary;
try {
  const addresses = Object.values(networkInterfaces())
    .flat()
    .filter((i) => i?.family === 'IPv4' && !i.internal)
    .map((i) => i.address)
    .filter((ip) => {
      try {
        privateLanIp(ip);
        return true;
      } catch {
        return false;
      }
    });
  const ip = privateLanIp(
    process.env.RESQ_LAN_IP ??
      (addresses.length === 1 ? addresses[0] : undefined),
  );
  if (!addresses.includes(ip))
    throw new Error(
      'The selected private address is not assigned to this Mac.',
    );
  const parent = resolve('.local');
  await mkdir(parent, { recursive: true });
  temporary = await mkdtemp(join(parent, 'phone-tls-'));
  await chmod(temporary, 0o700);
  const run = (args) => {
    const result = spawnSync('openssl', args, {
      cwd: temporary,
      encoding: 'utf8',
    });
    if (result.status !== 0)
      throw new Error(
        'OpenSSL certificate generation failed. Check that OpenSSL is installed.',
      );
  };
  await writeFile(
    join(temporary, 'ca.cnf'),
    '[req]\ndistinguished_name=dn\nx509_extensions=ca\nprompt=no\n[dn]\nCN=RESQ Grid Private Device Test CA\n[ca]\nbasicConstraints=critical,CA:TRUE,pathlen:0\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\n',
  );
  await writeFile(
    join(temporary, 'leaf.cnf'),
    `[leaf]\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=IP:${ip}\nauthorityKeyIdentifier=keyid,issuer\n`,
  );
  run([
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    'ca.key',
    '-out',
    'ca.pem',
    '-days',
    '7',
    '-sha256',
    '-config',
    'ca.cnf',
  ]);
  run([
    'req',
    '-new',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    'server.key',
    '-out',
    'server.csr',
    '-subj',
    '/CN=RESQ Grid Private Device Test',
  ]);
  run([
    'x509',
    '-req',
    '-in',
    'server.csr',
    '-CA',
    'ca.pem',
    '-CAkey',
    'ca.key',
    '-CAcreateserial',
    '-out',
    'server.pem',
    '-days',
    '7',
    '-sha256',
    '-extfile',
    'leaf.cnf',
    '-extensions',
    'leaf',
  ]);
  for (const file of ['ca.key', 'server.key'])
    await chmod(join(temporary, file), 0o600);
  await writeFile(
    join(temporary, 'profile.json'),
    JSON.stringify({ ip, origin: `https://${ip}:5173` }, null, 2) + '\n',
    { mode: 0o600 },
  );
  const target = resolve('.local/phone-tls');
  // Refuse to replace an existing CA that may already be trusted on a device.
  await rename(temporary, target);
  temporary = undefined;
  console.log(
    `Prepared https://${ip}:5173. No listener started and no certificate trust installed.`,
  );
  console.log(
    'Public CA certificate: .local/phone-tls/ca.pem. Never share either .key file. Certificates expire after seven days.',
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  if (temporary) await rm(temporary, { recursive: true, force: true });
}
