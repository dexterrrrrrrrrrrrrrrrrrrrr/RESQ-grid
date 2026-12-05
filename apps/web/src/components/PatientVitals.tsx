import { VitalTrends } from './VitalTrends';
import { useEffect, useState, type FormEvent } from 'react';
import { VitalsViewSchema, VitalInputSchema } from '@resq/shared';
import type { z } from 'zod';
import { api, HttpError } from '../lib/api';
import { Button } from './ui/button';
type View = z.infer<typeof VitalsViewSchema>;
const fields = [
  { key: 'spo2', label: 'SpO2 (%)', unit: '%', min: 0, max: 100 },
  {
    key: 'heartRate',
    label: 'Heart rate (beats/min)',
    unit: 'beats/min',
    min: 0,
    max: 350,
  },
  {
    key: 'respiratoryRate',
    label: 'Respiratory rate (breaths/min)',
    unit: 'breaths/min',
    min: 0,
    max: 150,
  },
  {
    key: 'temperature',
    label: 'Temperature (°C)',
    unit: '°C',
    min: 10,
    max: 50,
  },
] as const;
function localTime() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
export function PatientVitals({
  incidentId,
  allowEntry = false,
}: {
  incidentId: string;
  allowEntry?: boolean;
}) {
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false),
    [measuredAt, setMeasuredAt] = useState(localTime);
  const [values, setValues] = useState<Record<string, string>>({});
  const [clientKey, setClientKey] = useState(() => crypto.randomUUID());
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    let active = true;
    let pending: AbortController | undefined;
    async function load() {
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      try {
        const result = VitalsViewSchema.parse(
          await api(`/incidents/${incidentId}/vitals`, {
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(8000),
            ]),
          }),
        );
        if (active && !controller.signal.aborted) {
          setView(result);
          setError('');
          setNow(Date.now());
        }
      } catch (e) {
        if (active && !controller.signal.aborted) {
          if (e instanceof HttpError && [401, 403, 404].includes(e.status))
            setView(null);
          setError(
            'Could not refresh patient vitals. Previously displayed readings may be out of date.',
          );
        }
      }
    }
    const changed = (e: Event) => {
      if ((e as CustomEvent<string>).detail === incidentId) void load();
    };
    const refresh = () => void load();
    void load();
    const timer = setInterval(refresh, 15000);
    window.addEventListener('resq-incident-update', changed);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      pending?.abort();
      clearInterval(timer);
      window.removeEventListener('resq-incident-update', changed);
      window.removeEventListener('focus', refresh);
    };
  }, [incidentId]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setNotice('');
    setError('');
    const time = new Date(measuredAt);
    if (!Number.isFinite(time.getTime())) {
      setError('Choose the time these readings were measured.');
      return;
    }
    const parsed = VitalInputSchema.safeParse({
      clientKey,
      measuredAt: time.toISOString(),
      values: Object.fromEntries(
        fields
          .filter((f) => values[f.key]?.trim())
          .map((f) => [f.key, Number(values[f.key])]),
      ),
    });
    if (!parsed.success) {
      setError(
        'Enter at least one measured value within the displayed limits. Leave unmeasured vitals empty.',
      );
      return;
    }
    setBusy(true);
    try {
      const result = VitalsViewSchema.parse(
        await api(`/incidents/${incidentId}/vitals`, {
          method: 'POST',
          body: JSON.stringify(parsed.data),
        }),
      );
      setView(result);
      setValues({});
      setClientKey(crypto.randomUUID());
      setMeasuredAt(localTime());
      setNotice(
        'Crew-entered readings saved to the patient record. See FHIR delivery status below.',
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function sync() {
    setBusy(true);
    setError('');
    try {
      setView(
        VitalsViewSchema.parse(
          await api(`/incidents/${incidentId}/vitals/sync`, {
            method: 'POST',
            body: '{}',
          }),
        ),
      );
      setNotice(
        'FHIR retry finished. Check the delivery status of each reading.',
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="workspace-card settings-card"
      aria-label="Patient vitals"
    >
      <h3>Patient vitals</h3>
      <p>
        Entered manually by the assigned crew. These are measured observations,
        not automatic sensor readings or a diagnosis.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {allowEntry && view?.canRecord && (
        <form onSubmit={(e) => void submit(e)}>
          <label>
            Measured at (your local time)
            <input
              type="datetime-local"
              required
              value={measuredAt}
              disabled={busy}
              onChange={(e) => {
                setMeasuredAt(e.target.value);
                setClientKey(crypto.randomUUID());
              }}
            />
          </label>
          <p>
            Record only values you measured. Leave other fields empty. Allowed
            input limits check data entry, not clinical safety.
          </p>
          {fields.map((f) => (
            <label key={f.key}>
              {f.label}
              <input
                type="number"
                min={f.min}
                max={f.max}
                step="0.1"
                disabled={busy}
                value={values[f.key] ?? ''}
                placeholder="Not measured"
                onChange={(e) => {
                  setValues((v) => ({ ...v, [f.key]: e.target.value }));
                  setClientKey(crypto.randomUUID());
                }}
              />
            </label>
          ))}
          <Button disabled={busy}>
            {busy ? 'Saving…' : 'Save measured vitals'}
          </Button>
        </form>
      )}
      {view && !view.fhirConfigured && (
        <p>
          Hospital updates use RESQ Grid. HAPI FHIR is not configured; these
          readings have not been sent to HAPI.
        </p>
      )}
      {view?.fhirConfigured && view.readings.some((r) => !r.fhirSyncedAt) && (
        <>
          <p>
            Some readings are saved in RESQ Grid but are awaiting HAPI FHIR
            confirmation.
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void sync()}
          >
            Retry next pending FHIR reading
          </Button>
        </>
      )}
      {view?.readings.length === 0 && (
        <p>No crew readings recorded yet. No values have been substituted.</p>
      )}
      {view && <VitalTrends readings={view.readings} />}
      {view?.readings.map((reading, index) => (
        <article key={reading.id}>
          <h4>
            {index === 0
              ? 'Latest recorded measurements'
              : 'Earlier measurements'}
          </h4>
          <p>
            Measured {new Date(reading.measuredAt).toLocaleString()} · Recorded
            by {reading.recordedBy}
          </p>
          {index === 0 &&
            now - new Date(reading.measuredAt).getTime() > 300000 && (
              <p>
                Over 5 minutes old. Obtain a fresh measurement when appropriate.
              </p>
            )}
          <dl>
            {fields.map((f) => (
              <div key={f.key}>
                <dt>{f.label}</dt>
                <dd>
                  {reading.values[f.key] === undefined
                    ? 'Not measured in this set'
                    : `${reading.values[f.key]} ${f.unit}`}
                </dd>
              </div>
            ))}
          </dl>
          <p>
            Source: crew-entered. Saved{' '}
            {new Date(reading.createdAt).toLocaleString()}.
          </p>
          <p>
            {reading.fhirSyncedAt
              ? `HAPI storage and read-back confirmed ${new Date(reading.fhirSyncedAt).toLocaleString()}`
              : 'Saved to RESQ Grid; HAPI storage not confirmed.'}
          </p>
        </article>
      ))}
    </section>
  );
}
