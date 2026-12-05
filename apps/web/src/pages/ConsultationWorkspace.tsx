import { useState } from 'react';
import { Link } from 'react-router';
import { StatusLabels } from '@resq/shared';
import { ConsultationPanel } from '../components/ConsultationPanel';
import { useCare } from '../lib/care';
import { useSession } from '../lib/session';
import { portalPath } from '../data/portals';
export function ConsultationWorkspace() {
  const { incidents, loading, error, live } = useCare();
  const { user } = useSession();
  const [selected, setSelected] = useState('');
  const available = incidents.filter(
    (i) =>
      i.ambulance &&
      i.hospital &&
      !['REQUESTED', 'COMPLETED', 'CANCELLED'].includes(i.status),
  );
  const incident = available.find((i) => i.id === selected) ?? available[0];
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">CONNECTED RESPONSE</span>
          <h1>Video consultation</h1>
          <p>
            Assigned ambulance crews and the receiving hospital meet here for
            the same request.
          </p>
        </div>
      </div>
      <section className="workspace-card settings-card">
        <h2>Join your response partner</h2>
        <p>
          Both teams open Video consultation, choose the same request and select
          Join consultation. Allow camera and microphone access. Use
          microphone-only mode if a camera is unavailable.
        </p>
        <p>
          Media is not recorded. A connected session does not by itself confirm
          that the other team can hear or see you; check the incoming-media
          indicators and confirm with your teammate.
        </p>
      </section>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status">Loading your assigned requests…</p>
      ) : !incident ? (
        <section className="workspace-card settings-card">
          <h2>No active consultation available</h2>
          <p>
            A command-center assignment must connect an ambulance and receiving
            hospital first. Completed and cancelled requests cannot open a call.
          </p>
          <Link to={user ? portalPath(user.role) : '/login'}>
            Return to overview
          </Link>
        </section>
      ) : (
        <section className="workspace-card settings-card">
          <label>
            Choose assigned request
            <select
              value={incident.id}
              onChange={(e) => setSelected(e.target.value)}
            >
              {available.map((i) => (
                <option value={i.id} key={i.id}>
                  {i.id.slice(0, 8)} · {i.location}
                </option>
              ))}
            </select>
          </label>
          <p>
            {StatusLabels[incident.status]} · {incident.ambulance?.label} ·{' '}
            {incident.hospital?.name}
          </p>
          <p className="input-note">
            Request updates:{' '}
            {live
              ? 'live connection'
              : 'reconnecting; checking every 15 seconds'}
            .
          </p>
          <ConsultationPanel key={incident.id} incidentId={incident.id} />
        </section>
      )}
    </>
  );
}
