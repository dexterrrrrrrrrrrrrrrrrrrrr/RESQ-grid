import { isIP } from 'node:net';
export function privateLanIp(value) {
  if (isIP(value ?? '') !== 4)
    throw new Error('Choose one private IPv4 address assigned to this Mac.');
  const [a, b] = value.split('.').map(Number);
  if (!(
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  ))
    throw new Error(
      'Phone testing requires a private Wi-Fi address; public and loopback addresses are rejected.',
    );
  return value;
}
