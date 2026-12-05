import { HospitalReadiness } from '../components/HospitalReadiness';
import { PatientVitals } from '../components/PatientVitals';
import { Link } from 'react-router';
import { IssueHandover, ReceiveHandover } from '../components/QrHandover';
import { Freshness } from '../components/Freshness';
import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { careDraftReducer, careValue, newCareDraft } from '../lib/care-draft';
import { HospitalCareSchema, type Incident } from '@resq/shared';
import type { z } from 'zod';
import { api, HttpError } from '../lib/api';
import { useCare } from '../lib/care';
import { Button } from '../components/ui/button';
type Data = z.infer<typeof HospitalCareSchema>;
type Care = Data['patients'][number]['care'];
export function HospitalWorkspace() {
  const { network, refresh: refreshNetwork } = useCare();
  const [data, setData] = useState<Data | null>(null);
  const [message, setMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [careError, setCareError] = useState('');
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    try {
      const updated = HospitalCareSchema.parse(
        await api('/hospital/care', {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(8000),
          ]),
        }),
      );
      if (controller.signal.aborted) return;
      setData(updated);
      setCheckedAt(new Date().toISOString());
      setCareError('');
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof HttpError && [401, 403].includes(error.status))
        setData(null);
      setCareError((error as Error).message);
      throw error;
    }
  }, []);
  useEffect(() => {
    const load = () => {
      void refresh().catch(() => {});
    };
    load();
    const timer = setInterval(load, 15000);
    window.addEventListener('resq-incident-update', load);
    window.addEventListener('resq-network-update', load);
    window.addEventListener('focus', load);
    return () => {
      clearInterval(timer);
      pending.current?.abort();
      window.removeEventListener('resq-incident-update', load);
      window.removeEventListener('resq-network-update', load);
      window.removeEventListener('focus', load);
    };
  }, [refresh]);
  async function run(path: string, body: unknown) {
    setBusy(true);
    setMessage('');
    setActionError('');
    let saved = false;
    try {
      await api(path, { method: 'POST', body: JSON.stringify(body) });
      saved = true;
      setMessage('Hospital information saved.');
      await Promise.all([refresh(), refreshNetwork()]);
    } catch (error) {
      setActionError(
        saved
          ? 'Your change was saved, but the latest view could not be refreshed.'
          : error instanceof Error
            ? error.message
            : 'Could not save.',
      );
    } finally {
      setBusy(false);
    }
    return saved;
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">HOSPITAL CARE</span>
          <h1>Patients, people and capacity.</h1>
          <p>
            Keep actual bed totals, handovers and doctor assignments current.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() =>
            void Promise.all([refresh(), refreshNetwork()]).catch((e) =>
              setCareError(e.message),
            )
          }
        >
          Refresh
        </Button>
      </div>
      {checkedAt && (
        <p className="input-note">
          Care records checked {new Date(checkedAt).toLocaleTimeString()}.
          Updates refresh automatically.
        </p>
      )}
      {(actionError || careError) && (
        <p className="form-error" role="alert">
          {actionError || `Care records may be out of date: ${careError}`}
        </p>
      )}
      {message && (
        <p role="status" className="form-success">
          {message}
        </p>
      )}
      <section className="workspace-card settings-card">
        <h2>Talk to the incoming crew</h2>
        <p>
          Open an assigned request to join its private video or audio
          consultation.
        </p>
        <Link className="button primary" to="/hospital/consultations">
          Open video consultation
        </Link>
      </section>
      <ReceiveHandover onReceived={refresh} />
      <section className="workspace-card settings-card">
        <h2>Bed capacity</h2>
        <p>
          Enter the operational bed total. Reserved and occupied beds are
          protected.
        </p>
        {network?.hospitals.map((h) => (
          <div key={h.id}>
            <h3>{h.name}</h3>
            {h.resources.map((r) => (
              <form
                className="care-controls"
                key={r.id + r.updatedAt}
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(`/hospital/resources/${r.id}/capacity`, {
                    total: Number(new FormData(e.currentTarget).get('total')),
                    expectedUpdatedAt: r.updatedAt,
                  });
                }}
              >
                <label>
                  Total beds
                  <input
                    name="total"
                    type="number"
                    min={r.reserved + r.occupied}
                    max="10000"
                    defaultValue={r.total}
                    required
                  />
                </label>
                <span>
                  {r.available} available · {r.reserved} reserved · {r.occupied}{' '}
                  occupied
                </span>
                <Freshness at={r.updatedAt} />
                <Button disabled={busy}>Update total</Button>
              </form>
            ))}
          </div>
        ))}
        {network?.hospitals.length === 0 && (
          <p>
            <Link to="/hospital">Register your hospital on the overview</Link>{' '}
            before entering actual capacity.
          </p>
        )}
      </section>
      <section className="workspace-card settings-card">
        <h2>Doctor directory</h2>
        <p>
          Hospital-entered staff details. Confirm qualifications through your
          own organization.
        </p>
        <form
          className="care-controls"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const f = new FormData(form);
            void run('/hospital/doctors', {
              name: f.get('name'),
              specialty: f.get('specialty'),
            }).then((saved) => {
              if (saved) form.reset();
            });
          }}
        >
          <label>
            Doctor name
            <input name="name" minLength={2} maxLength={80} required />
          </label>
          <label>
            Specialty
            <input name="specialty" minLength={2} maxLength={80} required />
          </label>
          <Button disabled={busy}>Add doctor</Button>
        </form>
        {data?.doctors.map((d) => (
          <p key={d.id}>
            {d.name} · {d.specialty}
          </p>
        ))}
      </section>
      <section className="workspace-card settings-card">
        <h2>Patient care</h2>
        {data?.patients.length === 0 && (
          <p>No patients have been assigned to this hospital.</p>
        )}
        {data?.patients.map((p) => (
          <article className="care-patient" key={p.id}>
            <h3>{p.name}</h3>
            <p>
              {p.id.slice(0, 8)} · {p.reservation.toLowerCase()}
            </p>
            <HospitalReadiness key={`ready:${p.id}`} incidentId={p.id} />
            <PatientVitals key={`vitals:${p.id}`} incidentId={p.id} />
            <CareForm
              key={p.id}
              care={p.care}
              doctors={data.doctors}
              disabled={busy || p.reservation === 'DISCHARGED'}
              save={(body) => run(`/incidents/${p.id}/care`, body)}
            />
            {p.reservation === 'ADMITTED' && (
              <Button
                disabled={busy}
                variant="outline"
                onClick={() => {
                  if (
                    window.confirm(
                      'Confirm discharge and release this patient’s bed?',
                    )
                  )
                    void run(`/hospital/patients/${p.id}/discharge`, {});
                }}
              >
                Discharge & release bed
              </Button>
            )}
            {p.care?.dischargedAt && (
              <p>Discharged {new Date(p.care.dischargedAt).toLocaleString()}</p>
            )}
          </article>
        ))}
      </section>
    </>
  );
}
function CareForm({
  care,
  doctors,
  disabled,
  save,
}: {
  care: Care;
  doctors?: Data['doctors'];
  disabled: boolean;
  save: (body: unknown) => Promise<unknown>;
}) {
  const [draft, dispatch] = useReducer(
    careDraftReducer,
    careValue(care),
    newCareDraft,
  );
  useEffect(() => {
    dispatch({ type: 'receive', value: careValue(care) });
  }, [care]);
  const conflict = draft.latest.updatedAt !== draft.base.updatedAt;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (conflict) return;
    void save({
      handover: draft.handover,
      doctorId: draft.doctorId,
      expectedUpdatedAt: draft.base.updatedAt,
    });
  }
  return (
    <form onSubmit={submit}>
      <label>
        Clinical handover
        <textarea
          name="handover"
          maxLength={4000}
          value={draft.handover}
          onChange={(event) =>
            dispatch({ type: 'edit', handover: event.target.value })
          }
          disabled={disabled}
          rows={4}
        />
      </label>
      {doctors && (
        <label>
          Assigned doctor
          <select
            name="doctorId"
            value={draft.doctorId ?? ''}
            onChange={(event) =>
              dispatch({ type: 'edit', doctorId: event.target.value || null })
            }
            disabled={disabled}
          >
            <option value="">Not assigned</option>
            {doctors
              .filter((d) => d.active)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} · {d.specialty}
                </option>
              ))}
          </select>
        </label>
      )}
      {conflict && (
        <div className="form-error" role="alert">
          <p>
            This record changed while you were editing. Your draft above has
            been kept. Review the latest saved record below before continuing.
          </p>
          <p style={{ whiteSpace: 'pre-wrap' }}>
            {draft.latest.handover || 'No saved handover text.'}
          </p>
          <p>
            Latest doctor:{' '}
            {doctors?.find((doctor) => doctor.id === draft.latest.doctorId)
              ?.name ??
              (draft.latest.doctorId ? 'Assigned doctor' : 'Not assigned')}
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => dispatch({ type: 'loadLatest' })}
          >
            Replace draft with latest saved record
          </Button>
        </div>
      )}
      <Button disabled={disabled || conflict}>
        Save handover{doctors ? ' & doctor' : ''}
      </Button>
    </form>
  );
}
export function CrewHandover({ incident }: { incident: Incident }) {
  const [care, setCare] = useState<Care>(null),
    [loaded, setLoaded] = useState(false),
    [message, setMessage] = useState(''),
    [loadError, setLoadError] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    setCare(null);
    setLoaded(false);
    setMessage('');
    setLoadError('');
    let pending: AbortController | undefined;
    const load = async () => {
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      try {
        const updated = await api<Care>(`/incidents/${incident.id}/care`, {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(8000),
          ]),
        });
        if (active && !controller.signal.aborted) {
          setCare(updated);
          setLoaded(true);
          setLoadError('');
        }
      } catch (error) {
        if (active && !controller.signal.aborted) {
          if (
            error instanceof HttpError &&
            [401, 403, 404].includes(error.status)
          ) {
            setCare(null);
            setLoaded(false);
          }
          setLoadError(
            `Care record may be out of date: ${(error as Error).message}`,
          );
        }
      }
    };
    const changed = (event: Event) => {
      if ((event as CustomEvent<string>).detail === incident.id) void load();
    };
    const focus = () => void load();
    void load();
    const timer = setInterval(() => void load(), 15000);
    window.addEventListener('resq-incident-update', changed);
    window.addEventListener('focus', focus);
    return () => {
      active = false;
      pending?.abort();
      clearInterval(timer);
      window.removeEventListener('resq-incident-update', changed);
      window.removeEventListener('focus', focus);
    };
  }, [incident.id]);
  async function save(body: unknown) {
    setBusy(true);
    try {
      setCare(
        await api<Care>(`/incidents/${incident.id}/care`, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      );
      setMessage('Handover saved for the receiving hospital.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not save handover.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <h3>Patient handover</h3>
      {['TO_HOSPITAL', 'ARRIVED'].includes(incident.status) ? (
        <IssueHandover incidentId={incident.id} />
      ) : (
        <p>
          QR handover unlocks here after the hospital confirms and you start
          transport.
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {loadError && (
        <p className="form-error" role="alert">
          {loadError}
        </p>
      )}
      {loaded && (
        <CareForm key={incident.id} care={care} disabled={busy} save={save} />
      )}
    </section>
  );
}
