import { describe, expect, it } from 'vitest';
import { phoneOrigin } from '../scripts/phone-config.mjs';
describe('private phone preview configuration', () => {
  it('normalizes a single exact HTTPS origin', () => {
    expect(phoneOrigin('https://phone.example.test/')).toBe(
      'https://phone.example.test',
    );
  });
  it.each([
    undefined,
    'bad',
    'http://phone.example.test',
    'https://user:pass@phone.example.test',
    'https://phone.example.test/sos',
    'https://phone.example.test/?key=value',
    'https://phone.example.test/#x',
    'https://*.example.test',
    'https://.example.test',
  ])('refuses an unsafe or ambiguous address: %s', (value) => {
    expect(() => phoneOrigin(value)).toThrow();
  });
});
