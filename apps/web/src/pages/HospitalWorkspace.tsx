import { Link } from 'react-router';
import { IssueHandover, ReceiveHandover } from '../components/QrHandover';
import { Freshness } from '../components/Freshness';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { HospitalCareSchema, type Incident } from '@resq/shared';
import type { z } from 'zod';
import { api } from '../lib/api';
import { useCare } from '../lib/care';
import { Button } from '../components/ui/button';
type Data = z.infer<typeof HospitalCareSchema>;
type Care = Data['patients'][number]['care'];
export function HospitalWorkspace() {
  const { network, refresh: refreshNetwork } = useCare();
  const [data, setData] = useState<Data | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(
    async () => setData(HospitalCareSchema.parse(await api('/hospital/care'))),
    [],
  );
  useEffect(() => {
    void refresh().catch((e) => setMessage(e.message));
  }, [refresh]);
  async function run(path: string, body: unknown) {
    setBusy(true);
    setMessage('');
    try {
      await api(path, { method: 'POST', body: JSON.stringify(body) });
      await Promise.all([refresh(), refreshNetwork()]);
      setMessage('Hospital information saved.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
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
              setMessage(e.message),
            )
          }
        >
          Refresh
        </Button>
      </div>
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
          <p>Register your hospital on the overview first.</p>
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
            }).then(() => form.reset());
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
            <CareForm
              key={p.care?.updatedAt ?? p.id}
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
  save: (body: unknown) => Promise<void>;
}) {
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void save({
      handover: f.get('handover'),
      doctorId: doctors ? f.get('doctorId') || null : (care?.doctorId ?? null),
      expectedUpdatedAt: care?.updatedAt ?? null,
    });
  }
  return (
    <form onSubmit={submit}>
      <label>
        Clinical handover
        <textarea
          name="handover"
          maxLength={4000}
          defaultValue={care?.handover ?? ''}
          disabled={disabled}
          rows={4}
        />
      </label>
      {doctors && (
        <label>
          Assigned doctor
          <select
            name="doctorId"
            defaultValue={care?.doctorId ?? ''}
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
      <Button disabled={disabled}>
        Save handover{doctors ? ' & doctor' : ''}
      </Button>
    </form>
  );
}
export function CrewHandover({ incident }: { incident: Incident }) {
  const [care, setCare] = useState<Care>(null),
    [loaded, setLoaded] = useState(false),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void api<Care>(`/incidents/${incident.id}/care`)
      .then((c) => {
        if (active) {
          setCare(c);
          setLoaded(true);
        }
      })
      .catch((e) => {
        if (active) setMessage(e.message);
      });
    return () => {
      active = false;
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
      {loaded && (
        <CareForm
          key={care?.updatedAt ?? 'new'}
          care={care}
          disabled={busy}
          save={save}
        />
      )}
    </section>
  );
}
