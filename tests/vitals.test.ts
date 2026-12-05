import { afterEach, describe, expect, it, vi } from 'vitest';
import { VitalInputSchema } from '../packages/shared/src/index';
import {
  fhirBase,
  makeVitalBundle,
  sendVitalBundle,
} from '../apps/api/src/vitals-fhir';
const reading = {
  id: 'reading-1',
  patientId: 'patient-1',
  incidentId: 'incident-1',
  measuredAt: new Date('2026-12-05T07:00:00Z'),
  values: { spo2: 97, heartRate: 82, respiratoryRate: 18, temperature: 36.8 },
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe('manual patient vitals', () => {
  it('accepts a partial measurement without inventing missing values', () => {
    const input = VitalInputSchema.parse({
      clientKey: crypto.randomUUID(),
      measuredAt: reading.measuredAt.toISOString(),
      values: { spo2: 97 },
    });
    expect(input.values).toEqual({ spo2: 97 });
    const output = makeVitalBundle({ ...reading, values: input.values });
    expect(output.observations).toHaveLength(1);
  });
  it('rejects empty, unknown, nonnumeric, nonfinite and impossible readings', () => {
    for (const values of [
      {},
      { spo2: 101 },
      { spo2: -1 },
      { heartRate: '80' },
      { heartRate: Infinity },
      { respiratoryRate: 151 },
      { temperature: 200 },
      { bloodPressure: 120 },
      { spo2: 97, unknown: 8 },
    ]) {
      expect(
        VitalInputSchema.safeParse({
          clientKey: crypto.randomUUID(),
          measuredAt: reading.measuredAt.toISOString(),
          values,
        }).success,
      ).toBe(false);
    }
  });
  it('binds each FHIR vital to the same patient, episode, measurement time and manual provenance', () => {
    const a = makeVitalBundle(reading),
      b = makeVitalBundle(reading);
    expect(a).toEqual(b);
    expect(a.observations.map((o) => o.code.coding[0].code)).toEqual([
      '2708-6',
      '8867-4',
      '9279-1',
      '8310-5',
    ]);
    for (const o of a.observations) {
      expect(o.subject.reference).toBe('Patient/resq-patient-1');
      expect(o.encounter.reference).toBe('Encounter/resq-incident-1');
      expect(o.effectiveDateTime).toBe(reading.measuredAt.toISOString());
      expect(o.meta.tag[0].code).toBe('crew-manual');
    }
    expect(a.bundle.entry.every((e) => e.request.method === 'PUT')).toBe(true);
  });
  it('does not allow remote or credential-bearing FHIR destinations', () => {
    for (const url of [
      'https://example.org/fhir',
      'http://name:password@localhost/fhir',
      'http://localhost/fhir?token=x',
    ]) {
      vi.stubEnv('HAPI_FHIR_URL', url);
      expect(() => fhirBase()).toThrow();
    }
    vi.stubEnv('HAPI_FHIR_URL', 'http://127.0.0.1:8090/baseR4/');
    expect(fhirBase()).toBe('http://127.0.0.1:8090/baseR4');
  });
  it('requires successful storage AND matching read-back before confirming FHIR delivery', async () => {
    const { bundle, observations } = makeVitalBundle(reading);
    const mock = vi.fn(
      async (url: string) =>
        new Response(
          JSON.stringify(
            url.endsWith('/baseR4')
              ? {
                  resourceType: 'Bundle',
                  type: 'transaction-response',
                  entry: bundle.entry.map(() => ({
                    response: { status: '201 Created' },
                  })),
                }
              : observations.find((o) => url.endsWith('/' + o.id)),
          ),
          { status: 200 },
        ),
    );
    vi.stubGlobal('fetch', mock);
    await expect(
      sendVitalBundle('http://127.0.0.1:8090/baseR4', reading),
    ).resolves.toBeUndefined();
    mock.mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            resourceType: 'Bundle',
            type: 'transaction-response',
            entry: [],
          }),
          { status: 200 },
        ),
    );
    await expect(
      sendVitalBundle('http://127.0.0.1:8090/baseR4', reading),
    ).rejects.toThrow();
  });
  it('rejects a read-back linked to another patient', async () => {
    const { bundle, observations } = makeVitalBundle(reading);
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async (url: string) =>
          new Response(
            JSON.stringify(
              url.endsWith('/baseR4')
                ? {
                    resourceType: 'Bundle',
                    type: 'transaction-response',
                    entry: bundle.entry.map(() => ({
                      response: { status: '200 OK' },
                    })),
                  }
                : {
                    ...observations.find((o) => url.endsWith('/' + o.id)),
                    subject: { reference: 'Patient/other' },
                  },
            ),
            { status: 200 },
          ),
      ),
    );
    await expect(
      sendVitalBundle('http://127.0.0.1:8090/baseR4', reading),
    ).rejects.toThrow('FHIR read-back mismatch');
  });
});
