import { CapacityReviewQueue } from './CapacityReview';
import { useState } from 'react';
import { EscalationFeedSchema, ReassignmentOptionsSchema } from '@resq/shared';
import type { z } from 'zod';
import { api } from '../lib/api';
import { useLiveResource } from '../hooks/useLiveResource';
import { Button } from './ui/button';
type Alert = z.infer<typeof EscalationFeedSchema>['alerts'][number];
export function CommandEscalations({
  onSelect,
  disconnected,
}: {
  onSelect: (id: string) => void;
  disconnected: boolean;
}) {
  const { data, error, refresh } = useLiveResource(
    '/incidents/review-alerts',
    EscalationFeedSchema,
  );
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [failure, setFailure] = useState('');
  async function acknowledge(a: Alert) {
    setBusy(true);
    setFailure('');
    setNotice('');
    try {
      await api(`/incidents/${a.incidentId}/review-alerts/acknowledge`, {
        method: 'POST',
        body: JSON.stringify({ kind: a.kind, occurrence: a.occurrence }),
      });
      setNotice(
        'Review acknowledgement saved. The alert remains until its cause is resolved.',
      );
      refresh();
    } catch (e) {
      setFailure((e as Error).message);
      refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <CapacityReviewQueue onSelect={onSelect} />
      <section
        className="workspace-card settings-card"
        aria-label="Command response escalations"
      >
        <h2>Response escalations</h2>
        <p>
          Review dispatch, crew acceptance and hospital confirmation delays
          after 2 minutes, plus missing or stale crew GPS. Acknowledging an
          alert records review; it does not resolve the underlying delay.
        </p>
        {(error || failure) && (
          <p role="alert" className="form-error">
            {failure || error}
          </p>
        )}
        {disconnected && (
          <p role="status">
            Connection interrupted. Displayed alerts may be stale.
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
        {data && (
          <>
            <p>
              {data.alerts.length} active reminders · Checked{' '}
              {new Date(data.checkedAt).toLocaleTimeString()}
            </p>
            {data.limited && (
              <p>
                Showing the first 200 active responses ordered by priority and
                age. Additional responses may need review.
              </p>
            )}
            {!data.alerts.length && (
              <p>
                No active response currently crosses these review thresholds.
              </p>
            )}
            <ul>
              {data.alerts.map((a) => (
                <li key={`${a.incidentId}:${a.kind}`}>
                  <h3>
                    #{a.incidentId.slice(0, 8).toUpperCase()} · {a.reason}
                  </h3>
                  <p>Since {new Date(a.since).toLocaleString()}</p>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => onSelect(a.incidentId)}
                  >
                    Open response
                  </Button>
                  {a.acknowledgedAt ? (
                    <p>
                      Reviewed by {a.acknowledgedBy} ·{' '}
                      {new Date(a.acknowledgedAt).toLocaleString()}
                    </p>
                  ) : (
                    <Button
                      type="button"
                      disabled={busy || !!error || disconnected}
                      onClick={() => void acknowledge(a)}
                    >
                      Acknowledge review
                    </Button>
                  )}
                  {a.kind === 'CREW_WAIT' && (
                    <ReplacementCrew
                      key={a.occurrence}
                      incidentId={a.incidentId}
                      onChanged={refresh}
                    />
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </>
  );
}
function ReplacementCrew({
  incidentId,
  onChanged,
}: {
  incidentId: string;
  onChanged: () => void;
}) {
  const [options, setOptions] = useState<z.infer<
      typeof ReassignmentOptionsSchema
    > | null>(null),
    [selected, setSelected] = useState(''),
    [reviewed, setReviewed] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [done, setDone] = useState(false);
  async function load() {
    setBusy(true);
    setError('');
    setReviewed(false);
    setSelected('');
    try {
      setOptions(
        ReassignmentOptionsSchema.parse(
          await api(`/incidents/${incidentId}/reassignment-options`),
        ),
      );
    } catch (e) {
      setOptions(null);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function replace() {
    if (!options) return;
    setBusy(true);
    setError('');
    try {
      await api(`/incidents/${incidentId}/reassign`, {
        method: 'POST',
        body: JSON.stringify({
          assignmentId: options.assignmentId,
          ambulanceId: selected,
          reviewed,
        }),
      });
      setOptions(null);
      setDone(true);
      onChanged();
    } catch (e) {
      setError((e as Error).message);
      setOptions(null);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <p>
        Replacement is available only while this assignment is unaccepted.
        Accepted and ongoing responses must be coordinated directly.
      </p>
      <Button
        type="button"
        variant="outline"
        disabled={busy || done}
        onClick={() => void load()}
      >
        Review replacement crews
      </Button>
      {options && (
        <>
          <label>
            Eligible replacement
            <select
              value={selected}
              disabled={busy}
              onChange={(e) => {
                setSelected(e.target.value);
                setReviewed(false);
              }}
            >
              <option value="">Choose a crew</option>
              {options.candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label} · {c.crewName} · {c.distanceKm.toFixed(2)} km
                  straight-line
                </option>
              ))}
            </select>
          </label>
          {!options.candidates.length && (
            <p>
              No eligible replacement has a fresh GPS fix within the service
              radius.
            </p>
          )}
          <label>
            <input
              type="checkbox"
              disabled={busy}
              checked={reviewed}
              onChange={(e) => setReviewed(e.target.checked)}
            />
            I reviewed the replacement and will coordinate with both crews. The
            existing hospital reservation will stay in place.
          </label>
          <Button
            type="button"
            disabled={busy || !selected || !reviewed}
            onClick={() => void replace()}
          >
            Confirm crew replacement
          </Button>
        </>
      )}
      {done && (
        <p role="status">Crew replaced. Hospital reservation retained.</p>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </div>
  );
}
