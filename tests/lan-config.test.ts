import { expect, it } from 'vitest';
import { privateLanIp } from '../scripts/lan-config.mjs';
it('limits the optional phone listener to exact private IPv4 addresses', () => {
  for (const ip of ['10.0.0.1', '172.16.1.2', '172.31.255.1', '192.168.1.8'])
    expect(privateLanIp(ip)).toBe(ip);
  for (const ip of [
    undefined,
    '0.0.0.0',
    '127.0.0.1',
    '8.8.8.8',
    '172.32.1.1',
    '::',
    'localhost',
    '192.168.1.8; echo bad',
    '192.168.999.1',
  ])
    expect(() => privateLanIp(ip)).toThrow();
});
