import { CapacityReview } from '../components/CapacityReview';
import { HospitalReadiness } from '../components/HospitalReadiness';
import { PatientVitals } from '../components/PatientVitals';
import {
  SosDetails,
  IncidentTranslation,
  emptySosText,
} from '../components/SosDetails';
import { TrustedTracking } from '../components/TrustedTracking';
import { ResponseSyncStatus } from '../components/ResponseSyncStatus';
import { IncidentMessages } from '../components/IncidentMessages';
import { AssignmentReadiness } from '../components/AssignmentReadiness';
import { VoiceSos } from '../components/VoiceSos';
import { ResponseAttention } from '../components/ResponseAttention';
import { filterRequests, type RequestFilter } from '../lib/response-review';
import { Link } from 'react-router';
import { CrewHandover } from './HospitalWorkspace';
import { RequirementEditor } from '../components/RequirementEditor';
import { submitDurable } from '../lib/offline';
import { ConsultationPanel } from '../components/ConsultationPanel';
import { LocationPicker } from '../components/LocationPicker';
import { MapPanel } from '../components/MapPanel';
import { LiveOperations, IncidentRoute } from '../components/LiveOperations';
import type { LocationPoint } from '../lib/location';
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
  CircleAlert,
  CircleCheck,
  ClipboardList,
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
  const {
    incidents,
    network,
    loading,
    error,
    live,
    refresh,
    refreshing,
    lastSyncedAt,
    storageWarning,
  } = useCare();
  const [create, setCreate] = useState(false);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<RequestFilter>('ALL');
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  useEffect(() => {
    const delivered = () => {
      setNotice('A saved update was delivered to the response network.');
      void refresh();
    };
    window.addEventListener('resq-delivered', delivered);
    return () => window.removeEventListener('resq-delivered', delivered);
  }, [refresh]);
  if (!user) return null;
  const config = portals[user.role];
  const active = incidents.filter((i) => !terminal(i.status));
  const resourcesOnly = ['resources', 'coverage'].includes(section);
  const baseList =
    section === 'journeys'
      ? incidents.filter((i) => i.status !== 'REQUESTED')
      : incidents;
  const list = filterRequests(baseList, query, statusFilter);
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
      const response =
        path === 'status'
          ? await submitDurable(user!, `/incidents/${incident.id}/status`, {
              status,
              expectedStatus: incident.status,
              mutationKey: crypto.randomUUID(),
            })
          : {
              queued: false,
              data: await api(`/incidents/${incident.id}/${path}`, {
                method: 'POST',
                body: '{}',
              }),
            };
      if (response.queued) {
        setNotice(
          'Update saved on this device. It has not reached the response team yet.',
        );
        return;
      }
      const updated = IncidentSchema.parse(response.data);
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
      <ResponseSyncStatus
        at={lastSyncedAt}
        refreshing={refreshing}
        error={error}
        warning={storageWarning}
        refresh={refresh}
      />
      <LiveOperations role={user.role} network={network} refresh={refresh} />
      {['AMBULANCE', 'HOSPITAL'].includes(user.role) && (
        <section className="workspace-card settings-card">
          <h2>Video consultation</h2>
          <p>
            Talk with the assigned ambulance crew or receiving hospital for an
            active request. Both teams join the same request.
          </p>
          <Link className="button primary" to={`/${config.slug}/consultations`}>
            Open video consultation
          </Link>
        </section>
      )}
      {user.role === 'AMBULANCE' && (
        <section className="workspace-card settings-card">
          <h2>QR hospital handover</h2>
          <p>
            Open your assigned request below. Accept → Start response → Arrived
            at scene → Start hospital journey → Arrived at hospital.
          </p>
          <p>
            Once the hospital has confirmed and transport has started, the
            request’s Patient handover section shows{' '}
            <strong>Create new handover QR</strong>. The hospital scans it in{' '}
            <strong>Patient care → Receive crew handover</strong> after you mark
            arrival.
          </p>
          {!active.length && (
            <p>
              The QR becomes available when you have an active assignment. There
              is no patient handover code to issue yet.
            </p>
          )}
          <Link to="/ambulance/assignments">View my assignments</Link>
        </section>
      )}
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
      {!loading && !resourcesOnly && (
        <ResponseAttention
          incidents={baseList}
          role={user.role}
          disconnected={!live || !!error}
          onSelect={(id) => {
            setQuery('');
            setStatusFilter('ALL');
            setSelected(id);
            setActionError('');
          }}
        />
      )}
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
            <div className="request-filters">
              <label>
                Search requests
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="ID, location, patient or team"
                  maxLength={160}
                />
              </label>
              <label>
                Request status
                <select
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as RequestFilter)
                  }
                >
                  <option value="ALL">All statuses</option>
                  <option value="ACTIVE">Active responses</option>
                  {Object.entries(StatusLabels).map(([value, label]) => (
                    <option value={value} key={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <p role="status">
                Showing {list.length} of {baseList.length} loaded requests
              </p>
              {(query || statusFilter !== 'ALL') && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setQuery('');
                    setStatusFilter('ALL');
                  }}
                >
                  Clear filters
                </Button>
              )}
            </div>
            {list.length === 0 && baseList.length > 0 ? (
              <div className="empty-state">
                <h3>No matching requests</h3>
                <p>Try another search or clear the status filter.</p>
              </div>
            ) : list.length === 0 ? (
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
                <IncidentTranslation incident={detail} />
                {user.role === 'CITIZEN' && (
                  <TrustedTracking
                    key={`tracking:${detail.id}:${user.id}`}
                    incidentId={detail.id}
                    closed={terminal(detail.status)}
                  />
                )}
                <IncidentRoute incident={detail} />
                {['AMBULANCE', 'HOSPITAL', 'COMMAND'].includes(user.role) && (
                  <PatientVitals
                    key={`vitals:${detail.id}:${user.id}`}
                    incidentId={detail.id}
                    allowEntry={user.role === 'AMBULANCE'}
                  />
                )}
                {['AMBULANCE', 'HOSPITAL', 'COMMAND'].includes(user.role) &&
                  detail.hospital && (
                    <HospitalReadiness
                      key={`ready:${detail.id}:${user.id}`}
                      incidentId={detail.id}
                    />
                  )}
                {['AMBULANCE', 'HOSPITAL', 'COMMAND'].includes(user.role) &&
                  detail.hospital && (
                    <CapacityReview
                      key={`capacity:${detail.id}:${user.id}`}
                      incidentId={detail.id}
                    />
                  )}
                {user.role === 'COMMAND' && detail.status === 'REQUESTED' && (
                  <RequirementEditor
                    key={`requirement:${detail.id}`}
                    incident={detail}
                    refresh={refresh}
                  />
                )}
                {user.role === 'AMBULANCE' &&
                  detail.ambulance &&
                  !terminal(detail.status) && (
                    <CrewHandover
                      key={`handover:${detail.id}`}
                      incident={detail}
                    />
                  )}
                {detail.decision && (
                  <p className="dispatch-explanation">{detail.decision}</p>
                )}
                <ResponseActions
                  incident={detail}
                  role={user.role}
                  busy={busy}
                  onAction={(path, status) => void action(detail, path, status)}
                />
                {['AMBULANCE', 'HOSPITAL'].includes(user.role) &&
                  !terminal(detail.status) &&
                  detail.ambulance && (
                    <ConsultationPanel
                      key={`consultation:${detail.id}`}
                      incidentId={detail.id}
                    />
                  )}
                <IncidentMessages
                  key={`${detail.id}:${user.id}`}
                  incidentId={detail.id}
                  closed={terminal(detail.status)}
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
              <h2>
                {baseList.length
                  ? 'No matching request selected.'
                  : 'A connected response starts here.'}
              </h2>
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
          onQueued={() => {
            setCreate(false);
            setNotice(
              'SOS saved on this device, awaiting delivery. No response team has received it yet.',
            );
          }}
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
        <AssignmentReadiness
          key={incident.id}
          incidentId={incident.id}
          busy={busy}
          onAssign={() => onAction('assign')}
        />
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
        <h2>Connected response network</h2>
      </div>
      <MapPanel
        points={[
          ...network.hospitals.map((h) => ({
            id: h.id,
            title: h.name,
            latitude: h.latitude,
            longitude: h.longitude,
            tone: 'hospital' as const,
          })),
          ...network.ambulances
            .filter((a) => a.locationAt)
            .map((a) => ({
              id: a.id,
              title: a.label,
              latitude: a.latitude,
              longitude: a.longitude,
              tone: 'crew' as const,
            })),
        ]}
      />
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
                  ? a.sharing &&
                    a.locationAt &&
                    Date.now() - new Date(a.locationAt).getTime() < 120000
                    ? 'Crew sharing current GPS'
                    : 'GPS unavailable or stale · not eligible for dispatch'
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
function RequestDialog({
  onClose,
  onCreated,
  onQueued,
}: {
  onQueued: () => void;
  onClose: () => void;
  onCreated: (incident: Incident) => Promise<void>;
}) {
  const { user } = useSession();
  const dialog = useRef<HTMLDialogElement>(null);
  const requestKey = useRef(crypto.randomUUID());
  const [location, setLocation] = useState<LocationPoint | null>(null);
  const [sosText, setSosText] = useState(emptySosText);
  const setDescription = (description: string) =>
    setSosText((previous) => ({
      ...previous,
      description,
      englishTranslation: null,
    }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const parsed = CreateIncidentSchema.safeParse({
      requestKey: requestKey.current,
      ...sosText,
      description:
        sosText.description.trim() ||
        'Emergency assistance requested. No further details provided.',
      location: location?.name,
      latitude: location?.latitude,
      longitude: location?.longitude,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setBusy(true);
    try {
      const result = await submitDurable(user!, '/incidents', parsed.data);
      if (result.queued) {
        onQueued();
        return;
      }
      const incident = IncidentSchema.parse(result.data);
      await onCreated(incident);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="request-dialog"
      onCancel={onClose}
      aria-labelledby="help-title"
    >
      <div className="dialog-header">
        <div>
          <span className="eyebrow">EMERGENCY ASSISTANCE</span>
          <h2 id="help-title">Request help</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Close request form">
          <X />
        </button>
      </div>
      <form onSubmit={submit}>
        <p className="dialog-intro">
          Tell your connected response team what happened and where to find you.
          This app does not replace your local emergency telephone service.
        </p>
        <SosDetails value={sosText} onChange={setSosText} disabled={busy} />
        <VoiceSos
          key={sosText.sourceLanguage}
          language={sosText.sourceLanguage}
          hasLocation={!!location}
          onUse={setDescription}
        />
        <LocationPicker value={location} onChange={setLocation} />
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        <div className="dialog-actions">
          <Button type="button" variant="outline" onClick={onClose}>
            Go back
          </Button>
          <Button type="submit" disabled={busy || !location}>
            {busy ? 'Sending request…' : 'Send help request'}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
