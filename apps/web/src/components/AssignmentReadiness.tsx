import { useEffect, useState } from 'react';
import {
  AssignmentReadinessSchema,
  type AssignmentReadiness as Readiness,
} from '@resq/shared';
import { api } from '../lib/api';
import { Button } from './ui/button';
export function AssignmentReadiness({
  incidentId,
  busy,
  onAssign,
}: {
  incidentId: string;
  busy: boolean;
  onAssign: () => void;
}) {
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    let pending: AbortController | undefined;
    const check = async () => {
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      try {
        const data = AssignmentReadinessSchema.parse(
          await api(`/incidents/${incidentId}/assignment-readiness`, {
            signal: controller.signal,
          }),
        );
        if (active && !controller.signal.aborted) {
          setReadiness(data);
          setError('');
        }
      } catch (e) {
        if (active && !controller.signal.aborted) {
          setReadiness(null);
          setError((e as Error).message);
        }
      }
    };
    void check();
    const timer = setInterval(() => void check(), 15000);
    window.addEventListener('focus', check);
    return () => {
      active = false;
      pending?.abort();
      clearInterval(timer);
      window.removeEventListener('focus', check);
    };
  }, [incidentId, retry]);
  return (
    <section aria-label="Assignment readiness">
      <p>
        Assignment needs an available crew with fresh GPS and a compatible
        hospital bed within 50 km. Distances are straight-line estimates.
      </p>
      {error ? (
        <p className="form-error" role="alert">
          Readiness could not be checked: {error}
        </p>
      ) : readiness ? (
        <div role="status">
          <p>
            <strong>
              {readiness.ready ? 'Ready to assign' : 'Assignment blocked'}
            </strong>{' '}
            · Eligible crews: {readiness.eligibleCrewCount} · Available
            compatible beds: {readiness.eligibleBedCount}
          </p>
          {!!readiness.blockers.length && (
            <ul>
              {readiness.blockers.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          )}
          <p className="input-note">
            Checked {new Date(readiness.checkedAt).toLocaleTimeString()}.
            Refreshes every 15 seconds; availability is checked again when
            assigning.
          </p>
        </div>
      ) : (
        <p role="status">Checking crew GPS and hospital capacity…</p>
      )}
      <div className="call-controls">
        <Button disabled={busy} onClick={onAssign}>
          {busy ? 'Assigning…' : 'Assign nearest team'}
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            setReadiness(null);
            setError('');
            setRetry((n) => n + 1);
          }}
        >
          Recheck availability
        </Button>
      </div>
    </section>
  );
}
