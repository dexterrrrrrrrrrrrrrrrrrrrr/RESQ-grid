import { useEffect, useState, type FormEvent } from 'react';
import { PlanningInputSchema } from '@resq/shared';
import { LocationPicker } from '../components/LocationPicker';
import { MapPanel } from '../components/MapPanel';
import { Button } from '../components/ui/button';
import { api } from '../lib/api';
import { useCare } from '../lib/care';
import type { LocationPoint } from '../lib/location';
interface Run {
  id: string;
  name: string;
  createdAt: string;
  data: {
    kind: 'hypothetical';
    networkAt: string;
    problem: {
      incidents: {
        id: string;
        latitude: number;
        longitude: number;
        priority: number;
      }[];
      ambulances: { id: string; latitude: number; longitude: number }[];
      hospitals: {
        id: string;
        latitude: number;
        longitude: number;
        capacity: number;
      }[];
    };
    solution: {
      status: string;
      optimal: boolean;
      distanceKm: number;
      assignments: {
        incidentId: string;
        ambulanceId: string;
        resourceId: string;
        pickupKm: number;
        transportKm: number;
      }[];
      unassigned: string[];
      baseline: { assigned: number; distanceKm: number };
      components: number;
    };
  };
}
export function PlanningWorkspace() {
  const [point, setPoint] = useState<LocationPoint | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [selected, setSelected] = useState<Run | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { network } = useCare();
  useEffect(() => {
    api<Run[]>('/planning')
      .then(setRuns)
      .catch((e) => setError(e.message));
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const input = PlanningInputSchema.safeParse({
      name: f.get('name'),
      latitude: point?.latitude,
      longitude: point?.longitude,
      count: Number(f.get('count')),
      radius: Number(f.get('radius')),
      seed: Number(f.get('seed')),
      closedResources: f.getAll('closedResources'),
    });
    if (!input.success) {
      setError(input.error.issues[0].message);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const run = await api<Run>('/planning', {
        method: 'POST',
        body: JSON.stringify(input.data),
      });
      setSelected(run);
      setRuns((previous) => [run, ...previous].slice(0, 20));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const data = selected?.data;
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">NETWORK RESILIENCE</span>
          <h1>Plan for the unexpected.</h1>
          <p>
            Explore hypothetical demand against your actual connected crews and
            reported hospital capacity.
          </p>
        </div>
      </div>
      <div className="planning-layout">
        <section className="workspace-card operations-content">
          <h2>Create a scenario</h2>
          <p className="input-note">
            Planning never creates live emergencies, reserves beds or dispatches
            crews. All planned demand is hypothetical.
          </p>
          <form onSubmit={submit}>
            <label>
              Scenario name
              <input
                name="name"
                required
                minLength={3}
                maxLength={100}
                placeholder="Flood response near the city center"
              />
            </label>
            <LocationPicker value={point} onChange={setPoint} />
            <div className="inline-form">
              <label>
                Planned requests
                <input
                  name="count"
                  type="number"
                  min={1}
                  max={20}
                  defaultValue={5}
                  required
                />
              </label>
              <label>
                Radius (km)
                <input
                  name="radius"
                  type="number"
                  min={0.1}
                  max={30}
                  step={0.1}
                  defaultValue={3}
                  required
                />
              </label>
              <label>
                Scenario seed
                <input
                  name="seed"
                  type="number"
                  min={1}
                  max={2147483647}
                  defaultValue={1}
                  required
                />
              </label>
            </div>
            <fieldset>
              <legend>Facilities unavailable in this scenario</legend>
              {network.hospitals.map((h) => (
                <label className="checkbox-field" key={h.id}>
                  <input
                    type="checkbox"
                    name="closedResources"
                    value={h.resources[0]?.id}
                  />
                  {h.name}
                </label>
              ))}
            </fieldset>
            <Button disabled={busy || !point}>
              {busy ? 'Evaluating scenario…' : 'Evaluate scenario'}
            </Button>
          </form>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </section>
        <section className="workspace-card operations-content">
          <h2>Planning results</h2>
          {selected && data ? (
            <>
              <h3>{selected.name}</h3>
              <span className="role-chip">Hypothetical scenario</span>
              <p>
                Network snapshot: {new Date(data.networkAt).toLocaleString()}
              </p>
              <div className="care-metrics">
                <div className="metric-card">
                  <div>
                    <span>Assigned demand</span>
                    <strong>
                      {data.solution.assignments.length}/
                      {data.problem.incidents.length}
                    </strong>
                  </div>
                </div>
                <div className="metric-card">
                  <div>
                    <span>Unserved demand</span>
                    <strong>{data.solution.unassigned.length}</strong>
                  </div>
                </div>
              </div>
              <MapPanel
                points={[
                  ...data.problem.incidents.map((i) => ({
                    ...i,
                    title: `Planned request ${i.id} · urgency ${i.priority}`,
                    tone: 'request' as const,
                  })),
                  ...data.problem.hospitals.map((h) => ({
                    ...h,
                    title: `Registered facility · ${h.capacity} beds`,
                    tone: 'hospital' as const,
                  })),
                  ...data.problem.ambulances.map((a) => ({
                    ...a,
                    title: 'Connected crew',
                    tone: 'crew' as const,
                  })),
                ]}
              />
              <p>
                Joint allocation: {data.solution.distanceKm.toFixed(2)} km.
                Nearest-first comparison: {data.solution.baseline.assigned}{' '}
                assigned over {data.solution.baseline.distanceKm.toFixed(2)} km.
              </p>
              <p>
                {data.solution.optimal
                  ? 'Optimal allocation proven for this model.'
                  : 'Feasible allocation; optimality was not proven.'}{' '}
                Distances are straight-line. This is not a traffic or clinical
                prediction.
              </p>
              <p>
                {data.solution.components} connectivity groups in the
                eligibility graph.
              </p>
            </>
          ) : (
            <p>
              Choose a center and evaluate a scenario. Results use current data,
              not prefilled outcomes.
            </p>
          )}
          <h3>Saved scenarios</h3>
          {runs.length ? (
            runs.map((run) => (
              <button
                className="saved-run"
                key={run.id}
                onClick={() => setSelected(run)}
              >
                <strong>{run.name}</strong>
                <span>{new Date(run.createdAt).toLocaleString()}</span>
              </button>
            ))
          ) : (
            <p>No saved scenarios yet.</p>
          )}
        </section>
      </div>
    </>
  );
}
