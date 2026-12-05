import {
  SosDetails,
  IncidentTranslation,
  emptySosText,
  sosCopy,
} from '../components/SosDetails';
import { TrustedTracking } from '../components/TrustedTracking';
import { ResponseSyncStatus } from '../components/ResponseSyncStatus';
import { IncidentMessages } from '../components/IncidentMessages';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { CircleAlert, MapPin, Mic, ShieldCheck } from 'lucide-react';
import {
  CreateIncidentSchema,
  IncidentSchema,
  StatusLabels,
  type Incident,
  type PublicUser,
} from '@resq/shared';
import { Brand } from '../components/Brand';
import { Button } from '../components/ui/button';
import { LocationPicker } from '../components/LocationPicker';
import { VoiceSos } from '../components/VoiceSos';
import { InstallApp } from '../components/InstallApp';
import { useSession } from '../lib/session';
import { citizenSession } from '../lib/guest';
import { api } from '../lib/api';
import { useCare } from '../lib/care';
import { getLocation, type LocationPoint } from '../lib/location';
const terminal = (i: Incident) => ['COMPLETED', 'CANCELLED'].includes(i.status);
export function ImmediateSos() {
  const { user, setUser } = useSession();
  const {
    incidents,
    error: syncError,
    live,
    refresh,
    refreshing,
    lastSyncedAt,
    storageWarning,
  } = useCare();
  const [location, setLocation] = useState<LocationPoint | null>(null);
  const [sosText, setSosText] = useState(emptySosText);
  const description = sosText.description;
  const setDescription = (description: string) =>
    setSosText((previous) => ({
      ...previous,
      description,
      englishTranslation: null,
    }));
  const [busy, setBusy] = useState('');
  const [locationStatus, setLocationStatus] = useState('');
  const locationRequest = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      locationRequest.current?.abort();
      locationRequest.current = null;
    },
    [],
  );
  const [error, setError] = useState('');
  const [voice, setVoice] = useState(false);
  const [adjust, setAdjust] = useState(false);
  const [receipt, setReceipt] = useState<{
    incident: Incident;
    ownerId: string;
  } | null>(null);
  const [another, setAnother] = useState(false);
  const sending = useRef(false);
  const fallbackKey = useRef(crypto.randomUUID());
  const active = incidents.filter((i) => !terminal(i));
  const tracked =
    receipt && receipt.ownerId === user?.id
      ? (incidents.find((i) => i.id === receipt.incident.id) ??
        receipt.incident)
      : (active[0] ?? incidents[0]);
  const staff = !!user && user.role !== 'CITIZEN';
  async function session(): Promise<PublicUser> {
    const person = await citizenSession();
    setUser(person);
    return person;
  }
  function cancelLocation() {
    if (locationRequest.current) {
      locationRequest.current.abort();
      locationRequest.current = null;
      setBusy('');
    }
    setLocationStatus('');
  }
  async function locate() {
    locationRequest.current?.abort();
    const controller = new AbortController();
    locationRequest.current = controller;
    setBusy('location');
    setError('');
    setLocationStatus('Asking your device for its location…');
    try {
      const point = await getLocation({
        signal: controller.signal,
        onRetry: () =>
          setLocationStatus(
            'Still locating… Trying a precise device fix. You can choose a map point instead.',
          ),
      });
      if (!controller.signal.aborted) {
        setLocation(point);
        setLocationStatus(
          'Device location received. Check its accuracy before sending.',
        );
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        setError((e as Error).message);
        setLocationStatus('');
        setAdjust(true);
      }
    } finally {
      if (locationRequest.current === controller) {
        locationRequest.current = null;
        setBusy('');
      }
    }
  }
  async function openVoice() {
    setBusy('voice');
    setError('');
    try {
      await session();
      setVoice(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current || !location) return;
    sending.current = true;
    setBusy('send');
    setError('');
    try {
      const person = await session();
      const storageKey = `resq-sos-key:${person.id}`;
      let key: string = fallbackKey.current;
      try {
        key = sessionStorage.getItem(storageKey) ?? key;
        sessionStorage.setItem(storageKey, key);
      } catch {
        /* The page ref still protects retries when storage is disabled. */
      }
      const input = CreateIncidentSchema.parse({
        ...sosText,
        requestKey: key,
        description:
          description.trim() ||
          'Emergency assistance requested. No further details provided.',
        location: location.name,
        latitude: location.latitude,
        longitude: location.longitude,
      });
      const result = IncidentSchema.parse(
        await api('/incidents', {
          method: 'POST',
          body: JSON.stringify(input),
        }),
      );
      setReceipt({ incident: result, ownerId: person.id });
      setAnother(false);
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        /* Server receipt is authoritative. */
      }
      fallbackKey.current = crypto.randomUUID();
      setSosText(emptySosText);
      setVoice(false);
      void refresh();
    } catch (e) {
      setError(
        `SOS delivery has not been confirmed. ${(e as Error).message} Retry uses the same request reference.`,
      );
    } finally {
      sending.current = false;
      setBusy('');
    }
  }
  return (
    <div className="sos-page">
      <header className="sos-header">
        <Brand />
        <Link
          to={
            user && !user.isAnonymous ? `/${user.role.toLowerCase()}` : '/login'
          }
        >
          {staff ? 'Staff workspace' : 'Account / team sign in'}
        </Link>
      </header>
      <main className="sos-main">
        <div className="sos-heading">
          <span className="eyebrow">EMERGENCY ASSISTANCE</span>
          <h1>Help starts here.</h1>
          <p>
            No account or password needed. Share where you are and send your
            SOS.
          </p>
        </div>
        <aside className="sos-phone">
          <CircleAlert aria-hidden="true" />
          <p>
            For immediate emergency services in India,{' '}
            <a href="tel:112">call 112</a>. RESQ Grid sends requests to its
            connected response team; it does not contact 112.
          </p>
        </aside>
        {staff ? (
          <section className="sos-card">
            <h2>Keep your staff workspace secure</h2>
            <p>
              This browser is signed in as staff. Open citizen SOS in a separate
              browser profile so your staff session stays signed in.
            </p>
            <Link to={`/${user.role.toLowerCase()}`}>
              Return to your workspace
            </Link>
          </section>
        ) : (
          <>
            {tracked && !another && (
              <section
                className="sos-card sos-receipt"
                aria-label="SOS tracking"
              >
                <span className="eyebrow">
                  {terminal(tracked)
                    ? 'RESPONSE RECORD'
                    : 'SERVER RECEIPT CONFIRMED'}
                </span>
                <h2>{StatusLabels[tracked.status]}</h2>
                <ResponseSyncStatus
                  at={lastSyncedAt}
                  refreshing={refreshing}
                  error={syncError}
                  warning={storageWarning}
                  refresh={refresh}
                />
                <p>
                  {tracked.status === 'REQUESTED'
                    ? 'Your SOS is stored with the response team. A crew has not been assigned yet.'
                    : tracked.status === 'CANCELLED'
                      ? 'This request is cancelled.'
                      : tracked.status === 'COMPLETED'
                        ? 'Hospital admission has been recorded.'
                        : 'Follow the recorded response updates below.'}
                </p>
                <p className="sos-reference">
                  Request reference: <strong>{tracked.id}</strong>
                </p>
                <p>
                  <MapPin size={18} aria-hidden="true" /> {tracked.location}
                </p>
                <dl>
                  <dt>Ambulance</dt>
                  <dd>{tracked.ambulance?.label ?? 'Awaiting assignment'}</dd>
                  <dt>Hospital</dt>
                  <dd>{tracked.hospital?.name ?? 'Awaiting assignment'}</dd>
                </dl>
                <p role="status">
                  {syncError
                    ? 'Connection interrupted. Showing the last received update; status may have changed.'
                    : live
                      ? 'Live updates connected.'
                      : 'Checking updates every 15 seconds.'}
                </p>
                <IncidentTranslation incident={tracked} />
                <TrustedTracking
                  key={`tracking:${tracked.id}:${user?.id}`}
                  incidentId={tracked.id}
                  closed={terminal(tracked)}
                />
                <IncidentMessages
                  key={`${tracked.id}:${user?.id}`}
                  incidentId={tracked.id}
                  closed={terminal(tracked)}
                />
                <ol className="sos-timeline">
                  {tracked.history.map((event, i) => (
                    <li key={`${event.at}-${i}`}>
                      <strong>{StatusLabels[event.status]}</strong>
                      <span>{event.note}</span>
                      <time dateTime={event.at}>
                        {new Date(event.at).toLocaleString()}
                      </time>
                    </li>
                  ))}
                </ol>
                <div className="care-controls">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void refresh()}
                  >
                    Check latest status
                  </Button>
                  <Link className="text-link" to="/citizen/requests">
                    View all my requests
                  </Link>
                </div>
                <p className="input-note">
                  {user?.isAnonymous
                    ? 'Keep this browser session. Guest tracking uses a private session lasting up to 24 hours. Clearing cookies or signing out removes your access.'
                    : 'This request is available in your citizen account.'}
                </p>
                {user?.isAnonymous && (
                  <Link to="/signup">
                    Save request history with a citizen account
                  </Link>
                )}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setAnother(true);
                    setReceipt(null);
                  }}
                >
                  Request help for another emergency
                </Button>
              </section>
            )}
            {(!tracked || another) && (
              <form className="sos-card" onSubmit={(e) => void send(e)}>
                <h2>Where do you need help?</h2>
                <p>
                  Use your device location, or choose the exact point yourself.
                </p>
                <Button
                  type="button"
                  className="sos-locate"
                  disabled={!!busy}
                  onClick={() => void locate()}
                >
                  <MapPin size={22} />
                  {busy === 'location'
                    ? 'Finding your location…'
                    : location
                      ? 'Refresh my location'
                      : sosCopy[sosText.sourceLanguage].location}
                </Button>
                {locationStatus && <p role="status">{locationStatus}</p>}
                {busy === 'location' && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      cancelLocation();
                      setAdjust(true);
                    }}
                  >
                    Stop locating and choose on map
                  </Button>
                )}
                {location && (
                  <div className="sos-location" role="status">
                    <strong>{location.name}</strong>
                    <span>
                      {location.latitude.toFixed(5)},{' '}
                      {location.longitude.toFixed(5)}
                      {location.accuracy !== undefined
                        ? ` · accuracy ±${Math.round(location.accuracy)} m`
                        : ''}
                    </span>
                    <small>Check that this is where help is needed.</small>
                  </div>
                )}
                <Button
                  type="button"
                  variant="outline"
                  disabled={!!busy && busy !== 'location'}
                  onClick={() => {
                    if (busy === 'location') cancelLocation();
                    setAdjust(!adjust);
                  }}
                >
                  {adjust
                    ? 'Hide location editor'
                    : 'Choose or correct location on map'}
                </Button>
                {adjust && (
                  <LocationPicker
                    value={location}
                    onChange={(point) => {
                      cancelLocation();
                      setLocation(point);
                    }}
                    prepareSearch={session}
                  />
                )}
                <SosDetails
                  value={sosText}
                  onChange={setSosText}
                  prepareSession={session}
                  disabled={busy === 'send'}
                />
                {!voice && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!!busy}
                    onClick={() => void openVoice()}
                  >
                    <Mic size={20} />
                    {busy === 'voice'
                      ? 'Opening assistant…'
                      : 'Use voice assistant (optional)'}
                  </Button>
                )}
                {voice && (
                  <VoiceSos
                    key={sosText.sourceLanguage}
                    language={sosText.sourceLanguage}
                    hasLocation={!!location}
                    onUse={setDescription}
                  />
                )}
                <div className="sos-send">
                  <Button
                    type="submit"
                    className="sos-send-button"
                    disabled={!!busy || !location}
                  >
                    {busy === 'send'
                      ? 'Sending SOS…'
                      : sosCopy[sosText.sourceLanguage].send}
                  </Button>
                  <p>
                    {location
                      ? 'Sends your selected location and details to the connected response team.'
                      : 'Select a location to enable sending. Voice and AI are optional.'}
                  </p>
                </div>
                {another && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setAnother(false)}
                  >
                    Return to my request
                  </Button>
                )}
              </form>
            )}
          </>
        )}
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        <p className="sos-privacy">
          <ShieldCheck size={18} /> Your request is private to you and the
          authorized response team. A request reference alone cannot open it.
        </p>
        <InstallApp />
      </main>
    </div>
  );
}
