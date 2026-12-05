import { useState, type FormEvent } from 'react';
import { HospitalReadinessSchema } from '@resq/shared';
import type { z } from 'zod';
import { api } from '../lib/api';
import { useLiveResource } from '../hooks/useLiveResource';
import { Button } from './ui/button';
type View = z.infer<typeof HospitalReadinessSchema>;
export function HospitalReadiness({ incidentId }: { incidentId: string }) {
  const { data, error, refresh } = useLiveResource(
    `/incidents/${incidentId}/hospital-readiness`,
    HospitalReadinessSchema,
  );
  return (
    <section
      className="workspace-card settings-card"
      aria-label="Hospital readiness checklist"
    >
      <h3>Hospital readiness</h3>
      <p>
        Reported by the receiving hospital. This checklist does not reserve
        another bed or guarantee clinical availability.
      </p>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {!data && !error && <p>Checking hospital readiness…</p>}
      {data && (
        <>
          <p role="status">
            <strong>
              {data.ready ? 'Hospital reports ready' : 'Readiness pending'}
            </strong>
          </p>
          <ul>
            <li>
              Incoming patient:{' '}
              {data.hospitalConfirmed
                ? 'hospital confirmed'
                : 'awaiting confirmation'}
            </li>
            <li>
              Bed prepared:{' '}
              {data.bedReady ? 'confirmed by hospital' : 'pending'}
            </li>
            <li>Receiving clinician: {data.doctorName ?? 'not selected'}</li>
            <li>
              Required equipment:{' '}
              {data.equipmentReady ? 'confirmed by hospital' : 'pending'}
            </li>
          </ul>
          <p>Arrival instructions: {data.instructions || 'Not provided'}</p>
          {data.updatedAt ? (
            <p>
              Updated by {data.updatedBy} ·{' '}
              {new Date(data.updatedAt).toLocaleString()}
            </p>
          ) : (
            <p>No readiness checklist has been saved yet.</p>
          )}
          {data.canEdit && (
            <ReadinessEditor
              key={incidentId}
              incidentId={incidentId}
              view={data}
              refresh={refresh}
            />
          )}
        </>
      )}
    </section>
  );
}
function ReadinessEditor({
  incidentId,
  view,
  refresh,
}: {
  incidentId: string;
  view: View;
  refresh: () => void;
}) {
  const [draft, setDraft] = useState(() => ({
    version: view.version,
    bedReady: view.bedReady,
    equipmentReady: view.equipmentReady,
    doctorId: view.doctorId ?? '',
    instructions: view.instructions,
  }));
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [error, setError] = useState('');
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await api(`/incidents/${incidentId}/hospital-readiness`, {
        method: 'POST',
        body: JSON.stringify({ ...draft, doctorId: draft.doctorId || null }),
      });
      setDraft((v) => ({ ...v, version: v.version + 1 }));
      setNotice('Readiness checklist saved.');
      refresh();
    } catch (e) {
      setError((e as Error).message);
      refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={(e) => void save(e)}>
      <label>
        <input
          type="checkbox"
          checked={draft.bedReady}
          disabled={busy}
          onChange={(e) =>
            setDraft((v) => ({ ...v, bedReady: e.target.checked }))
          }
        />
        Reserved bed is prepared for this patient
      </label>
      <label>
        Receiving clinician
        <select
          value={draft.doctorId}
          disabled={busy}
          onChange={(e) =>
            setDraft((v) => ({ ...v, doctorId: e.target.value }))
          }
        >
          <option value="">Not selected</option>
          {view.doctors.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} · {d.specialty}
            </option>
          ))}
        </select>
      </label>
      <label>
        <input
          type="checkbox"
          checked={draft.equipmentReady}
          disabled={busy}
          onChange={(e) =>
            setDraft((v) => ({ ...v, equipmentReady: e.target.checked }))
          }
        />
        Required equipment has been checked for this patient
      </label>
      <label>
        Arrival instructions
        <textarea
          maxLength={1000}
          value={draft.instructions}
          disabled={busy}
          onChange={(e) =>
            setDraft((v) => ({ ...v, instructions: e.target.value }))
          }
        />
      </label>
      {draft.version !== view.version && (
        <p role="status">
          The saved checklist changed. Load the latest values before saving;
          your draft has been retained.
        </p>
      )}
      <Button
        type="button"
        variant="outline"
        disabled={busy}
        onClick={() => {
          setDraft({
            version: view.version,
            bedReady: view.bedReady,
            equipmentReady: view.equipmentReady,
            doctorId: view.doctorId ?? '',
            instructions: view.instructions,
          });
          setError('');
          setNotice('Latest checklist loaded.');
        }}
      >
        Load latest checklist
      </Button>
      <Button disabled={busy || draft.version !== view.version}>
        {busy ? 'Saving…' : 'Save hospital readiness'}
      </Button>
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </form>
  );
}
