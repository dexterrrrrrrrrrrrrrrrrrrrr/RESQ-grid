import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Ambulance,
  Hospital,
  MapPin,
  Clock3,
  Radio,
  RefreshCw,
  Plus,
  X,
  Navigation,
  CircleAlert,
  CircleCheck,
  ClipboardList,
  ChevronDown,
} from 'lucide-react';
import {
  CreateIncidentSchema,
  IncidentSchema,
  NextStatus,
  StatusLabels,
  type Incident,
  type EmergencyStatus,
  type Role,
} from '@resq/shared';
import { Button } from '../components/ui/button';
import { useSession } from '../lib/session';
import { api } from '../lib/api';
import { useCare } from '../lib/care';
import { portals } from '../data/portals';

const terminal = (status: EmergencyStatus) =>
  ['COMPLETED', 'CANCELLED'].includes(status);
const shortDate = (at: string) =>
  new Date(at).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
const nextLabels: Partial<Record<EmergencyStatus, string>> = {
  ACCEPTED: 'Accept assignment',
  EN_ROUTE: 'Start response',
  AT_SCENE: 'Arrived at scene',
  TO_HOSPITAL: 'Start hospital journey',
  ARRIVED: 'Arrived at hospital',
  COMPLETED: 'Admit patient & complete',
};

export function CareWorkspace({ section = 'overview' }: { section?: string }) {
  const { user } = useSession();
  const { incidents, network, loading, error, live, refresh } = useCare();
  const [create, setCreate] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  if (!user) return null;
  const config = portals[user.role];
  const active = incidents.filter((i) => !terminal(i.status));
  const resourcesOnly = ['resources', 'coverage'].includes(section);
  const list =
    section === 'journeys'
      ? incidents.filter((i) => i.status !== 'REQUESTED')
      : incidents;
  const detail = list.find((i) => i.id === selected) ?? list[0];
  const title =
    section === 'overview'
      ? `Hello, ${user.name.split(' ')[0]}.`
      : (config.modules.find((m) => m.path === section)?.label ??
        'Response workspace');
  async function action(
    incident: Incident,
    path: string,
    status?: EmergencyStatus,
  ) {
    setBusy(true);
    setNotice('');
    setActionError('');
    try {
      const updated = IncidentSchema.parse(
        await api(`/incidents/${incident.id}/${path}`, {
          method: 'POST',
          body: JSON.stringify(status ? { status } : {}),
        }),
      );
      setSelected(updated.id);
      await refresh();
      setNotice(
        path === 'assign'
          ? 'Response team assigned and a hospital bed reserved.'
          : path === 'confirm'
            ? 'Incoming patient confirmed.'
            : StatusLabels[updated.status],
      );
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'We could not update this request.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">{config.short.toUpperCase()}</span>
          <h1>{title}</h1>
          <p>
            {section === 'overview'
              ? config.description
              : 'The latest information for your part of the response.'}
          </p>
        </div>
        <div className="care-heading-actions">
          <span className={`live-badge ${live ? 'connected' : ''}`}>
            <Radio size={15} />
            {live ? 'Live updates' : 'Reconnecting'}
          </span>
          <button
            className="refresh-button"
            onClick={() => void refresh()}
            aria-label="Refresh response information"
          >
            <RefreshCw size={17} />
          </button>
          {user.role === 'CITIZEN' && (
            <Button onClick={() => setCreate(true)} className="sos-trigger">
              <Plus size={17} /> Request help
            </Button>
          )}
        </div>
      </div>
      <div className="sample-network">
        <CircleAlert size={17} />
        <span>
          This installation uses a sample response network. It does not contact
          emergency services.
        </span>
      </div>
      <div className="care-metrics">
        <Metric
          label={
            user.role === 'CITIZEN' ? 'My active requests' : 'Active responses'
          }
          value={active.length}
          icon={ClipboardList}
        />
        <Metric
          label="Completed responses"
          value={incidents.filter((i) => i.status === 'COMPLETED').length}
          icon={CircleCheck}
        />
        {user.role !== 'CITIZEN' && (
          <Metric
            label={
              user.role === 'AMBULANCE'
                ? 'My vehicles available'
                : 'Beds available'
            }
            value={
              user.role === 'AMBULANCE'
                ? network.ambulances.filter((a) => a.status === 'AVAILABLE')
                    .length
                : network.hospitals
                    .flatMap((h) => h.resources)
                    .reduce((sum, r) => sum + r.available, 0)
            }
            icon={user.role === 'AMBULANCE' ? Ambulance : Hospital}
          />
        )}
      </div>
      {(error || actionError) && (
        <div className="form-error" role="alert">
          <CircleAlert size={18} />
          {actionError || error}
        </div>
      )}
      {notice && (
        <div className="form-success" role="status">
          <CircleCheck size={18} />
          {notice}
        </div>
      )}
      {loading ? (
        <div className="loading-state" role="status">
          <span className="spinner" />
          Loading response information…
        </div>
      ) : resourcesOnly ? (
        <NetworkView network={network} />
      ) : (
        <div className="care-columns">
          <section className="workspace-card incident-list">
            <div className="card-heading">
              <h2>
                {user.role === 'CITIZEN'
                  ? 'My emergency requests'
                  : user.role === 'HOSPITAL'
                    ? 'Incoming patients'
                    : user.role === 'AMBULANCE'
                      ? 'My assignments'
                      : 'Emergency requests'}
              </h2>
              <span className="count-badge">{list.length}</span>
            </div>
            {list.length === 0 ? (
              <div className="empty-state">
                <span className="empty-icon">
                  <ClipboardList size={32} />
                </span>
                <h3>
                  {user.role === 'CITIZEN'
                    ? 'No emergency requests yet'
                    : 'No requests in your workspace yet'}
                </h3>
                <p>
                  {user.role === 'CITIZEN'
                    ? 'If you need assistance within this response network, create a request with your location.'
                    : user.role === 'COMMAND'
                      ? 'Citizen requests will appear here as soon as they are received.'
                      : 'New requests will appear here when they are assigned to your team.'}
                </p>
                {user.role === 'CITIZEN' && (
                  <Button onClick={() => setCreate(true)}>
                    Create a request
                  </Button>
                )}
              </div>
            ) : (
              list.map((incident) => (
                <button
                  className={`incident-row ${detail?.id === incident.id ? 'selected' : ''}`}
                  key={incident.id}
                  onClick={() => {
                    setSelected(incident.id);
                    setNotice('');
                    setActionError('');
                  }}
                >
                  <div className="incident-row-top">
                    <strong>#{incident.id.slice(0, 8).toUpperCase()}</strong>
                    <StatusBadge status={incident.status} />
                  </div>
                  <p>{incident.description}</p>
                  <span>
                    <MapPin size={13} />
                    {incident.location}
                  </span>
                  <small>
                    <Clock3 size={12} />
                    {shortDate(incident.createdAt)}
                    {user.role !== 'CITIZEN'
                      ? ` · ${incident.citizenName}`
                      : ''}
                  </small>
                </button>
              ))
            )}
          </section>
          {detail ? (
            <section className="workspace-card incident-detail">
              <div className="card-heading">
                <h2>Response details</h2>
                <StatusBadge status={detail.status} />
              </div>
              <div className="detail-content">
                <div className="detail-request">
                  <span className="eyebrow">
                    REQUEST #{detail.id.slice(0, 8).toUpperCase()}
                  </span>
                  <h2>{detail.description}</h2>
                  <p>
                    <MapPin size={16} />
                    {detail.location}
                  </p>
                  <small>
                    {detail.latitude.toFixed(5)}, {detail.longitude.toFixed(5)}
                  </small>
                </div>
                <div className="response-partners">
                  <div>
                    <Ambulance size={21} />
                    <span>
                      <small>Response team</small>
                      <strong>
                        {detail.ambulance?.label ?? 'Awaiting assignment'}
                      </strong>
                      {detail.ambulance?.crewName && (
                        <em>{detail.ambulance.crewName}</em>
                      )}
                    </span>
                  </div>
                  <div>
                    <Hospital size={21} />
                    <span>
                      <small>Receiving hospital</small>
                      <strong>
                        {detail.hospital?.name ?? 'Awaiting assignment'}
                      </strong>
                      {detail.hospital && (
                        <em>
                          {detail.hospital.confirmation === 'PENDING'
                            ? 'Awaiting hospital confirmation'
                            : detail.hospital.confirmation === 'CONFIRMED'
                              ? 'Hospital confirmed'
                              : 'Patient admitted'}
                        </em>
                      )}
                    </span>
                  </div>
                </div>
                <ResponseActions
                  incident={detail}
                  role={user.role}
                  busy={busy}
                  onAction={(path, status) => void action(detail, path, status)}
                />
                <div className="response-timeline">
                  <h3>Response timeline</h3>
                  <ol>
                    {detail.history.map((event, index) => (
                      <li key={`${event.at}-${index}`}>
                        <span className="timeline-dot" />
                        <div>
                          <strong>{event.note}</strong>
                          <p>
                            {event.actor} · {shortDate(event.at)}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            </section>
          ) : (
            <section className="workspace-card no-detail">
              <Radio size={38} strokeWidth={1.3} />
              <h2>A connected response starts here.</h2>
              <p>
                Choose a request to see the team, hospital, and complete
                response timeline.
              </p>
            </section>
          )}
        </div>
      )}
      {section === 'overview' && user.role !== 'CITIZEN' && (
        <NetworkView network={network} compact />
      )}
      {create && (
        <RequestDialog
          onClose={() => setCreate(false)}
          onCreated={async (incident) => {
            setCreate(false);
            setSelected(incident.id);
            await refresh();
            setNotice('Your request was received by the command center.');
          }}
        />
      )}
    </>
  );
}
function Metric({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: number;
  icon: typeof ClipboardList;
}) {
  return (
    <div className="metric-card">
      <span className="metric-icon">
        <Icon size={22} />
      </span>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    </div>
  );
}
function StatusBadge({ status }: { status: EmergencyStatus }) {
  return (
    <span className={`incident-status status-${status.toLowerCase()}`}>
      {StatusLabels[status]}
    </span>
  );
}
function ResponseActions({
  incident,
  role,
  busy,
  onAction,
}: {
  incident: Incident;
  role: Role;
  busy: boolean;
  onAction: (path: string, status?: EmergencyStatus) => void;
}) {
  const next = NextStatus[incident.status];
  return (
    <div className="response-actions">
      {role === 'COMMAND' && incident.status === 'REQUESTED' && (
        <>
          <Button disabled={busy} onClick={() => onAction('assign')}>
            {busy ? 'Assigning…' : 'Assign nearest team'}
          </Button>
          <p>
            Matches an available crew and hospital within 50 km using
            straight-line distance.
          </p>
        </>
      )}
      {role === 'AMBULANCE' && next && next !== 'COMPLETED' && (
        <>
          <Button
            disabled={
              busy ||
              (next === 'TO_HOSPITAL' &&
                incident.hospital?.confirmation !== 'CONFIRMED')
            }
            onClick={() => onAction('status', next)}
          >
            {busy ? 'Updating…' : nextLabels[next]}
          </Button>
          {next === 'TO_HOSPITAL' &&
            incident.hospital?.confirmation !== 'CONFIRMED' && (
              <p>Waiting for the hospital to confirm the incoming patient.</p>
            )}
        </>
      )}
      {role === 'HOSPITAL' && incident.hospital?.confirmation === 'PENDING' && (
        <Button disabled={busy} onClick={() => onAction('confirm')}>
          {busy ? 'Confirming…' : 'Confirm incoming patient'}
        </Button>
      )}
      {role === 'HOSPITAL' &&
        incident.status === 'ARRIVED' &&
        incident.hospital?.confirmation === 'CONFIRMED' && (
          <Button
            disabled={busy}
            onClick={() => onAction('status', 'COMPLETED')}
          >
            {busy ? 'Updating…' : 'Admit patient & complete'}
          </Button>
        )}
      {role === 'CITIZEN' && incident.status === 'REQUESTED' && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => onAction('status', 'CANCELLED')}
        >
          Cancel request
        </Button>
      )}
      {terminal(incident.status) && (
        <p>
          {incident.status === 'COMPLETED'
            ? 'The emergency response is complete. The patient has been admitted.'
            : 'This request was cancelled before a team was assigned.'}
        </p>
      )}
    </div>
  );
}
function NetworkView({
  network,
  compact = false,
}: {
  network: ReturnType<typeof useCare>['network'];
  compact?: boolean;
}) {
  return (
    <section className={`network-view ${compact ? 'compact' : ''}`}>
      <div className="network-view-heading">
        <h2>Response network</h2>
        <span className="soon-badge">Synthetic sample resources</span>
      </div>
      <div className="network-resource-grid">
        {network.ambulances.map((a) => (
          <article key={a.id} className="workspace-card network-resource">
            <span className="icon-tile">
              <Ambulance />
            </span>
            <div>
              <h3>{a.label}</h3>
              <p>
                {a.status === 'AVAILABLE'
                  ? 'Crew available for dispatch'
                  : a.status === 'ASSIGNED'
                    ? 'Assigned to an active response'
                    : 'Offline · unavailable for dispatch'}
              </p>
            </div>
            <span
              className={`resource-status ${a.status === 'AVAILABLE' ? 'available' : ''}`}
            >
              {a.status === 'AVAILABLE'
                ? 'Available'
                : a.status === 'ASSIGNED'
                  ? 'On response'
                  : 'Offline'}
            </span>
          </article>
        ))}
        {network.hospitals.map((h) => (
          <article
            key={h.id}
            className="workspace-card network-resource hospital-resource"
          >
            <span className="icon-tile">
              <Hospital />
            </span>
            <div>
              <h3>{h.name}</h3>
              <p>{h.address}</p>
              <div className="bed-counts">
                {h.resources.map((r) => (
                  <span key={r.id}>
                    <strong>{r.available}</strong> available <b>·</b>{' '}
                    {r.reserved} reserved <b>·</b> {r.occupied} occupied
                  </span>
                ))}
              </div>
            </div>
          </article>
        ))}
      </div>
      {network.ambulances.length + network.hospitals.length === 0 && (
        <div className="workspace-card empty-state">
          <h3>No response resources connected</h3>
          <p>
            Contact your workspace administrator to connect crews and hospitals.
          </p>
        </div>
      )}
    </section>
  );
}
const locations = [
  {
    name: 'Central Bengaluru · demo location',
    latitude: 12.9716,
    longitude: 77.5946,
  },
  {
    name: 'Indiranagar · demo location',
    latitude: 12.9784,
    longitude: 77.6408,
  },
  {
    name: 'Koramangala · demo location',
    latitude: 12.9352,
    longitude: 77.6245,
  },
];
function RequestDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (incident: Incident) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const requestKey = useRef(crypto.randomUUID());
  const [location, setLocation] = useState(locations[0]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  function locate() {
    setLocating(true);
    setError('');
    if (!navigator.geolocation) {
      setError(
        'Location is unavailable. Choose a location or enter coordinates.',
      );
      setLocating(false);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocation({
          name: 'Current browser location',
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        setLocating(false);
      },
      () => {
        setError(
          'We could not get your location. Choose a demo location or enter coordinates.',
        );
        setLocating(false);
      },
      { timeout: 10000, enableHighAccuracy: true },
    );
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const form = new FormData(event.currentTarget);
    const parsed = CreateIncidentSchema.safeParse({
      requestKey: requestKey.current,
      description: form.get('description'),
      location: form.get('location'),
      latitude: Number(form.get('latitude')),
      longitude: Number(form.get('longitude')),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setBusy(true);
    try {
      const incident = IncidentSchema.parse(
        await api('/incidents', {
          method: 'POST',
          body: JSON.stringify(parsed.data),
        }),
      );
      await onCreated(incident);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Your request could not be sent. Please try again.',
      );
      setBusy(false);
    }
  }
  return (
    <dialog ref={dialog} className="request-dialog" onCancel={onClose}>
      <div className="dialog-header">
        <div>
          <span className="eyebrow">EMERGENCY ASSISTANCE</span>
          <h2>Request help</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Close request form">
          <X />
        </button>
      </div>
      <form onSubmit={submit}>
        <p className="dialog-intro">
          Tell the response team what happened and where to find you.
        </p>
        <div className="sample-network">
          <CircleAlert size={17} />
          <span>
            This request reaches the sample network only. It does not contact
            emergency services.
          </span>
        </div>
        <label>
          What happened?
          <textarea
            name="description"
            rows={3}
            minLength={5}
            maxLength={500}
            required
            placeholder="Describe the situation and the help you need."
          />
        </label>
        <label>
          Choose a location
          <span className="select-wrap">
            <select
              value={
                locations.find((l) => l.name === location.name)?.name ??
                'custom'
              }
              onChange={(event) => {
                const value = locations.find(
                  (l) => l.name === event.target.value,
                );
                if (value) setLocation(value);
                else setLocation({ name: '', latitude: 0, longitude: 0 });
              }}
            >
              <option value="custom">Current or custom location</option>
              {locations.map((l) => (
                <option key={l.name}>{l.name}</option>
              ))}
            </select>
            <ChevronDown size={17} />
          </span>
        </label>
        <button
          className="location-button"
          type="button"
          onClick={locate}
          disabled={locating}
        >
          <Navigation size={16} />
          {locating ? 'Getting location…' : 'Use my current location'}
        </button>
        <label>
          Address or landmark
          <input
            key={location.name}
            name="location"
            defaultValue={location.name}
            maxLength={160}
            required
          />
        </label>
        <div className="coordinate-fields">
          <label>
            Latitude
            <input
              key={`lat-${location.latitude}`}
              name="latitude"
              type="number"
              step="any"
              min={-90}
              max={90}
              defaultValue={location.latitude}
              required
            />
          </label>
          <label>
            Longitude
            <input
              key={`lng-${location.longitude}`}
              name="longitude"
              type="number"
              step="any"
              min={-180}
              max={180}
              defaultValue={location.longitude}
              required
            />
          </label>
        </div>
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        <div className="dialog-actions">
          <Button type="button" variant="outline" onClick={onClose}>
            Go back
          </Button>
          <Button type="submit" disabled={busy || locating}>
            {busy ? 'Sending request…' : 'Send help request'}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
