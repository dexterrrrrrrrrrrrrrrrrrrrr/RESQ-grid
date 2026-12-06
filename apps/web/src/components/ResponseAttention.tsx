import { CommandEscalations } from './CommandEscalations';
import { useEffect, useState } from 'react';
import type { Incident, Role } from '@resq/shared';
import { responseAlerts } from '../lib/response-review';
export function ResponseAttention({
  incidents,
  role,
  disconnected,
  onSelect,
}: {
  incidents: Incident[];
  role: Role;
  disconnected: boolean;
  onSelect: (id: string) => void;
}) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  if (role === 'CITIZEN') return null;
  if (role === 'COMMAND')
    return (
      <CommandEscalations onSelect={onSelect} disconnected={disconnected} />
    );
  const alerts = responseAlerts(incidents, role, now);
  return (
    <section
      className="workspace-card attention-panel"
      aria-label="Responses needing attention"
    >
      <div className="card-heading">
        <h2>Needs attention</h2>
        <span className="count-badge">{alerts.length}</span>
      </div>
      <div className="attention-content">
        <p>
          Review reminders after 2 minutes of waiting, or when assigned crew GPS
          is missing, paused or over 2 minutes old. These thresholds are
          operational reminders.
        </p>
        {disconnected && (
          <p role="status">
            Updates are disconnected or unavailable. These reminders may be
            based on older information.
          </p>
        )}
        {alerts.length ? (
          <ul>
            {alerts.map((a) => (
              <li key={a.incidentId}>
                <button type="button" onClick={() => onSelect(a.incidentId)}>
                  <strong>
                    Request #{a.incidentId.slice(0, 8).toUpperCase()}
                  </strong>
                  <span>{a.reasons.join(' · ')}</span>
                  <small>Open request</small>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p>
            No responses currently cross these review thresholds in the loaded
            records.
          </p>
        )}
      </div>
    </section>
  );
}
