import { watchCrewLocation } from '../lib/crew-location';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  RouteSchema,
  type Incident,
  type Network,
  type Role,
} from '@resq/shared';
import { api } from '../lib/api';
import {
  locationAvailable,
  locationError,
  type LocationPoint,
} from '../lib/location';
import { Button } from './ui/button';
import { LocationPicker } from './LocationPicker';
import { MapPanel } from './MapPanel';
interface Recommendation {
  token: string;
  status: string;
  optimal: boolean;
  assignments: {
    incidentId: string;
    ambulanceId: string;
    resourceId: string;
    pickupKm: number;
    transportKm: number;
    reason: string;
  }[];
  unassigned: string[];
  distanceKm: number;
  baseline: { assigned: number; distanceKm: number };
  basis: string;
}
export function LiveOperations({
  role,
  network,
  refresh,
}: {
  role: Role;
  network: Network;
  refresh: () => Promise<void>;
}) {
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [fix, setFix] = useState('');
  const [plan, setPlan] = useState<Recommendation | null>(null);
  const [point, setPoint] = useState<LocationPoint | null>(null);
  const tracker = useRef<(() => void) | null>(null);
  const generation = useRef(0);
  const last = useRef(0);
  const lastSaved = useRef(0);
  const pending = useRef(false);
  const requests = useRef<Promise<void>>(Promise.resolve());
  function send(path: string, body: unknown = {}) {
    const request = requests.current.then(() =>
      api(path, {
        method: 'POST',
        body: JSON.stringify(body),
        keepalive: true,
      }),
    );
    requests.current = request.then(
      () => {},
      () => {},
    );
    return request;
  }
  const stop = () => {
    generation.current++;
    tracker.current?.();
    tracker.current = null;
    setSharing(false);
    void send('/telemetry/stop')
      .then(() => refresh())
      .catch((e) =>
        setError(`Could not confirm sharing stopped: ${e.message}`),
      );
  };
  useEffect(
    () => () => {
      generation.current++;
      const wasTracking = tracker.current !== null;
      tracker.current?.();
      tracker.current = null;
      if (wasTracking) {
        // Serialize stop after an in-flight fix, so a late save cannot re-enable sharing.
        requests.current = requests.current
          .then(() =>
            api('/telemetry/stop', {
              method: 'POST',
              body: '{}',
              keepalive: true,
            }),
          )
          .then(
            () => {},
            () => {},
          );
      }
    },
    [],
  );
  function start() {
    setError('');
    try {
      locationAvailable();
    } catch (e) {
      setError((e as Error).message);
      return;
    }
    if (tracker.current) return;
    const session = ++generation.current;
    last.current = 0;
    setFix('');
    setSharing(true);
    tracker.current = watchCrewLocation(
      navigator.geolocation,
      (p) => {
        if (
          generation.current !== session ||
          pending.current ||
          Date.now() - last.current < 5000 ||
          p.timestamp <= lastSaved.current
        )
          return;
        if (p.timestamp < Date.now() - 60000) {
          setError(
            'The device returned an old location. Waiting for a fresh fix…',
          );
          return;
        }
        pending.current = true;
        last.current = Date.now();
        void send('/telemetry', {
          latitude: p.coords.latitude,
          longitude: p.coords.longitude,
          accuracy: p.coords.accuracy,
          timestamp: new Date(p.timestamp).toISOString(),
        })
          .then(() => {
            lastSaved.current = p.timestamp;
            if (generation.current !== session) return;
            setFix(
              `Location saved ${new Date(p.timestamp).toLocaleTimeString()} · ±${Math.round(p.coords.accuracy)} m`,
            );
            setError('');
            return refresh();
          })
          .catch((e) => {
            if (generation.current === session) setError(e.message);
          })
          .finally(() => {
            pending.current = false;
          });
      },
      (e, fatal) => {
        if (generation.current !== session) return;
        setError(
          fatal
            ? locationError(e)
            : 'Your device has not returned a location yet. Retrying automatically. Check browser location permission and macOS Location Services.',
        );
        if (fatal) stop();
      },
    );
  }
  async function run(path: string, body: unknown = {}) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await api<Recommendation>(path, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      if (path.endsWith('/preview')) setPlan(result);
      else {
        setPlan(null);
        setNotice('Saved successfully.');
        await refresh();
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function vehicle(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await run('/network/vehicle', {
      label: f.get('label'),
      status: f.get('status'),
    });
  }
  async function hospital(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (!point) {
      setError('Choose the actual hospital location.');
      return;
    }
    await run('/network/hospital', {
      name: f.get('name'),
      address: point.name,
      latitude: point.latitude,
      longitude: point.longitude,
      specialties: f.getAll('specialties'),
    });
  }
  if (role === 'CITIZEN') return null;
  return (
    <section className="workspace-card operations-card">
      <div className="card-heading">
        <h2>
          {role === 'COMMAND'
            ? 'Dispatch intelligence'
            : role === 'AMBULANCE'
              ? 'My response vehicle'
              : 'Hospital connection'}
        </h2>
      </div>
      <div className="operations-content">
        {role === 'COMMAND' && (
          <>
            <p>
              Review a joint allocation of the oldest urgent requests using
              fresh crew GPS, compatible hospitals and reported beds. No changes
              occur until you apply it.
            </p>
            <Button
              disabled={busy}
              onClick={() => void run('/dispatch/preview')}
            >
              {busy ? 'Calculating…' : 'Calculate dispatch plan'}
            </Button>
            {plan && (
              <div className="dispatch-plan">
                <h3>
                  {plan.assignments.length} recommended assignments ·{' '}
                  {plan.status}
                </h3>
                <p>
                  {plan.distanceKm.toFixed(2)} km combined straight-line
                  distance. Greedy comparison: {plan.baseline.assigned}{' '}
                  assigned, {plan.baseline.distanceKm.toFixed(2)} km.
                </p>
                {plan.assignments.map((a) => (
                  <article key={a.incidentId}>
                    <strong>Request #{a.incidentId.slice(0, 8)}</strong>
                    <p>
                      {network.ambulances.find((v) => v.id === a.ambulanceId)
                        ?.label ?? 'Crew'}{' '}
                      →{' '}
                      {network.hospitals.find((h) =>
                        h.resources.some((r) => r.id === a.resourceId),
                      )?.name ?? 'Hospital'}
                    </p>
                    <p>
                      {a.pickupKm.toFixed(2)} km pickup +{' '}
                      {a.transportKm.toFixed(2)} km hospital
                    </p>
                    <small>{a.reason}</small>
                  </article>
                ))}
                {plan.unassigned.length > 0 && (
                  <p>
                    {plan.unassigned.length} requests lack a compatible
                    available allocation.
                  </p>
                )}
                <p>
                  {plan.basis}.{' '}
                  {plan.optimal
                    ? 'The solver proved this objective optimal.'
                    : 'The best feasible allocation is shown; optimality was not proven.'}
                </p>
                <Button
                  disabled={busy || plan.assignments.length === 0}
                  onClick={() =>
                    void run('/dispatch/commit', { token: plan.token })
                  }
                >
                  Apply reviewed assignments
                </Button>
              </div>
            )}
          </>
        )}
        {role === 'AMBULANCE' && (
          <>
            <form className="inline-form" onSubmit={vehicle}>
              <label>
                Vehicle registration / call sign
                <input
                  name="label"
                  defaultValue={network.ambulances[0]?.label ?? ''}
                  minLength={2}
                  maxLength={40}
                  required
                />
              </label>
              <label>
                Availability
                <select
                  name="status"
                  defaultValue={
                    network.ambulances[0]?.status === 'OFFLINE'
                      ? 'OFFLINE'
                      : 'AVAILABLE'
                  }
                >
                  <option value="AVAILABLE">Available</option>
                  <option value="OFFLINE">Offline</option>
                </select>
              </label>
              <Button disabled={busy}>Save vehicle</Button>
            </form>
            <div className="tracking-controls">
              <Button
                type="button"
                onClick={sharing ? stop : start}
                disabled={!network.ambulances.length}
              >
                {sharing ? 'Stop sharing location' : 'Share live crew location'}
              </Button>
              <p>
                {sharing
                  ? fix
                    ? 'Live location is reaching the server. Keep this page open; only authorized response participants can see it.'
                    : 'Finding your device location… Sharing is confirmed only when a saved time appears below.'
                  : network.ambulances.length
                    ? 'Dispatch requires a location update within the last two minutes.'
                    : 'Save your actual vehicle registration above to enable location sharing.'}
              </p>
              {fix && <p role="status">{fix}</p>}
            </div>
          </>
        )}
        {role === 'HOSPITAL' &&
          (network.hospitals.length ? (
            <p>
              {network.hospitals.map((h) => h.name).join(', ')} is connected.
              Maintain beds and admissions in Hospital care.
            </p>
          ) : (
            <details>
              <summary>Register my hospital</summary>
              <form onSubmit={hospital}>
                <label>
                  Hospital name
                  <input name="name" minLength={3} maxLength={120} required />
                </label>
                <LocationPicker value={point} onChange={setPoint} />
                <fieldset>
                  <legend>Capabilities confirmed by your hospital</legend>
                  {['GENERAL', 'TRAUMA', 'CARDIAC', 'STROKE', 'PEDIATRIC'].map(
                    (s) => (
                      <label className="checkbox-field" key={s}>
                        <input
                          name="specialties"
                          type="checkbox"
                          value={s}
                          defaultChecked={s === 'GENERAL'}
                        />
                        {s}
                      </label>
                    ),
                  )}
                </fieldset>
                <Button disabled={busy}>Connect hospital</Button>
              </form>
            </details>
          ))}
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        {notice && (
          <div className="form-success" role="status">
            {notice}
          </div>
        )}
      </div>
    </section>
  );
}
export function IncidentRoute({ incident }: { incident: Incident }) {
  const [route, setRoute] = useState<ReturnType<
    typeof RouteSchema.parse
  > | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setRoute(null);
    setError('');
  }, [incident.id, incident.status]);
  async function load() {
    setBusy(true);
    setError('');
    try {
      setRoute(RouteSchema.parse(await api(`/incidents/${incident.id}/route`)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const crew = incident.ambulance;
  const hospital = incident.hospital;
  const fresh =
    crew?.sharing &&
    crew?.locationAt &&
    Date.now() - new Date(crew.locationAt).getTime() < 120000;
  return (
    <div className="incident-map">
      <MapPanel
        points={[
          {
            id: incident.id,
            title: 'Request location',
            latitude: incident.latitude,
            longitude: incident.longitude,
            tone: 'request',
          },
          ...(crew?.latitude !== undefined &&
          crew?.longitude !== undefined &&
          crew.locationAt
            ? [
                {
                  id: crew.id,
                  title: `${crew.label} · ${fresh ? 'current GPS' : 'last known location'}`,
                  latitude: crew.latitude,
                  longitude: crew.longitude,
                  tone: 'crew' as const,
                  accuracy: crew.accuracy ?? undefined,
                },
              ]
            : []),
          ...(hospital?.latitude !== undefined &&
          hospital?.longitude !== undefined
            ? [
                {
                  id: hospital.id,
                  title: hospital.name,
                  latitude: hospital.latitude,
                  longitude: hospital.longitude,
                  tone: 'hospital' as const,
                },
              ]
            : []),
        ]}
        route={route?.coordinates}
      />
      {crew && (
        <p className="input-note">
          {crew.locationAt
            ? `Crew GPS: ${new Date(crew.locationAt).toLocaleTimeString()} · ${fresh ? 'current' : 'stale or stopped'}`
            : 'Waiting for crew GPS.'}
        </p>
      )}
      {crew && hospital && (
        <Button
          variant="outline"
          type="button"
          disabled={busy || !fresh}
          onClick={() => void load()}
        >
          {busy ? 'Loading road route…' : 'Get road route'}
        </Button>
      )}
      {route && (
        <p>
          {(route.distance / 1000).toFixed(1)} km ·{' '}
          {Math.max(1, Math.round(route.duration / 60))} min road travel
          estimate from OSRM. Traffic and emergency conditions are not included.
        </p>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </div>
  );
}
