import { z } from 'zod';
import { VitalValuesSchema } from '@resq/shared';
export function fhirBase() {
  const raw = process.env.HAPI_FHIR_URL;
  if (!raw) return null;
  const u = new URL(raw);
  if (
    !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) ||
    !['http:', 'https:'].includes(u.protocol) ||
    u.username ||
    u.password ||
    u.search ||
    u.hash
  )
    throw new Error('HAPI_FHIR_URL must be a private local FHIR base URL.');
  return u.toString().replace(/\/$/, '');
}
export const vitalSpecs = [
  {
    key: 'spo2',
    label: 'SpO2',
    code: '2708-6',
    unit: '%',
    profile: 'oxygensat',
  },
  {
    key: 'heartRate',
    label: 'Heart rate',
    code: '8867-4',
    unit: '/min',
    profile: 'heartrate',
  },
  {
    key: 'respiratoryRate',
    label: 'Respiratory rate',
    code: '9279-1',
    unit: '/min',
    profile: 'resprate',
  },
  {
    key: 'temperature',
    label: 'Body temperature',
    code: '8310-5',
    unit: 'Cel',
    profile: 'bodytemp',
  },
] as const;
export function makeVitalBundle(input: {
  id: string;
  incidentId: string;
  patientId: string;
  measuredAt: Date;
  values: unknown;
}) {
  const values = VitalValuesSchema.parse(input.values);
  const patientId = `resq-${input.patientId}`,
    encounterId = `resq-${input.incidentId}`;
  const patient = {
    resourceType: 'Patient',
    id: patientId,
    identifier: [{ system: 'urn:resq-grid:patient', value: input.patientId }],
  };
  const encounter = {
    resourceType: 'Encounter',
    id: encounterId,
    status: 'unknown',
    class: {
      system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
      code: 'EMER',
    },
    subject: { reference: `Patient/${patientId}` },
    identifier: [{ system: 'urn:resq-grid:incident', value: input.incidentId }],
  };
  const observations = vitalSpecs
    .filter((s) => values[s.key] !== undefined)
    .map((s) => ({
      resourceType: 'Observation',
      id: `resq-${input.id}-${s.profile}`,
      meta: {
        profile: [`http://hl7.org/fhir/StructureDefinition/${s.profile}`],
        tag: [{ system: 'urn:resq-grid:source', code: 'crew-manual' }],
      },
      status: 'final',
      category: [
        {
          coding: [
            {
              system:
                'http://terminology.hl7.org/CodeSystem/observation-category',
              code: 'vital-signs',
            },
          ],
        },
      ],
      code: {
        coding: [
          { system: 'http://loinc.org', code: s.code, display: s.label },
        ],
      },
      subject: { reference: `Patient/${patientId}` },
      encounter: { reference: `Encounter/${encounterId}` },
      effectiveDateTime: input.measuredAt.toISOString(),
      valueQuantity: {
        value: values[s.key],
        system: 'http://unitsofmeasure.org',
        code: s.unit,
        unit: s.unit,
      },
      note: [
        {
          text: 'Entered manually by the assigned ambulance crew; not a connected sensor reading.',
        },
      ],
    }));
  return {
    observations,
    bundle: {
      resourceType: 'Bundle',
      type: 'transaction',
      entry: [patient, encounter, ...observations].map((resource) => ({
        resource,
        request: {
          method: 'PUT',
          url: `${resource.resourceType}/${resource.id}`,
        },
      })),
    },
  };
}
const responseSchema = z.object({
  resourceType: z.literal('Bundle'),
  type: z.literal('transaction-response'),
  entry: z.array(
    z.object({
      response: z.object({ status: z.string().regex(/^2\d\d(?: |$)/) }),
    }),
  ),
});
export async function sendVitalBundle(
  base: string,
  input: Parameters<typeof makeVitalBundle>[0],
) {
  const { bundle, observations } = makeVitalBundle(input);
  const signal = AbortSignal.timeout(5000);
  const response = await fetch(base, {
    method: 'POST',
    redirect: 'error',
    signal,
    headers: {
      'Content-Type': 'application/fhir+json',
      Accept: 'application/fhir+json',
    },
    body: JSON.stringify(bundle),
  });
  if (!response.ok) throw new Error('FHIR write failed');
  const accepted = responseSchema.parse(await response.json());
  if (accepted.entry.length !== bundle.entry.length)
    throw new Error('Incomplete FHIR transaction');
  await Promise.all(
    observations.map(async (o) => {
      const r = await fetch(`${base}/Observation/${o.id}`, {
        signal,
        redirect: 'error',
        headers: { Accept: 'application/fhir+json' },
      });
      if (!r.ok) throw new Error('FHIR read-back failed');
      const saved = await r.json();
      if (
        saved.resourceType !== 'Observation' ||
        saved.id !== o.id ||
        saved.subject?.reference !== o.subject.reference ||
        saved.encounter?.reference !== o.encounter.reference ||
        new Date(saved.effectiveDateTime).getTime() !==
          input.measuredAt.getTime() ||
        saved.valueQuantity?.value !== o.valueQuantity.value ||
        saved.valueQuantity?.code !== o.valueQuantity.code ||
        saved.valueQuantity?.system !== o.valueQuantity.system ||
        saved.code?.coding?.[0]?.code !== o.code.coding[0].code
      )
        throw new Error('FHIR read-back mismatch');
    }),
  );
}
