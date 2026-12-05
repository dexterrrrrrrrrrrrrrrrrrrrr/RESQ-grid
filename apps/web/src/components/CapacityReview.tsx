import { useState, type FormEvent } from 'react';
import {
  CapacityReviewViewSchema,
  CapacityReviewQueueSchema,
  ClinicalRequirementSchema,
} from '@resq/shared';
import type { z } from 'zod';
import { api } from '../lib/api';
import { useLiveResource } from '../hooks/useLiveResource';
import { Button } from './ui/button';
type View = z.infer<typeof CapacityReviewViewSchema>;
export function CapacityReviewQueue({
  onSelect,
}: {
  onSelect: (id: string) => void;
}) {
  const { data, error } = useLiveResource(
    '/capacity-reviews',
    CapacityReviewQueueSchema,
  );
  return (
    <section
      className="workspace-card settings-card"
      aria-label="Capacity review queue"
    >
      <h2>Hospital second-opinion requests</h2>
      <p>
        Competing arrivals need independent coordination. Current bed
        reservations remain protected.
      </p>
      {error && <p role="alert">{error}</p>}
      {data?.limited && (
        <p>Showing the oldest 100 requests. More requests are waiting.</p>
      )}
      {data && !data.reviews.length && (
        <p>No hospital capacity reviews waiting.</p>
      )}
      {data?.reviews.map((r) => (
        <div key={r.id}>
          <p>
            <strong>#{r.incidentId.slice(0, 8).toUpperCase()}</strong> ·{' '}
            {r.requesterName} · {r.requirement} ·{' '}
            {new Date(r.createdAt).toLocaleString()}
          </p>
          <p>{r.reason}</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => onSelect(r.incidentId)}
          >
            Review hospital options
          </Button>
        </div>
      ))}
    </section>
  );
}
export function CapacityReview({ incidentId }: { incidentId: string }) {
  const { data, error, refresh } = useLiveResource(
    `/incidents/${incidentId}/capacity-review`,
    CapacityReviewViewSchema,
  );
  return (
    <section
      className="workspace-card settings-card"
      aria-label="Hospital capacity second opinion"
    >
      <h3>Competing arrival · second opinion</h3>
      <p>
        If another critical patient is coming, request an independent capacity
        review. Clinical urgency must be assessed by clinicians; this system
        does not calculate criticality percentages or decide which patient
        should lose a bed.
      </p>
      <p>
        The current reservation stays protected. Alternatives below are for the
        competing arrival. They are reported general beds with the selected
        specialty within 50 km, ordered by straight-line distance from fresh
        crew GPS or the original SOS point. This is not a traffic ETA, ICU
        availability check, confirmed transfer or new booking.
      </p>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p>Checking capacity reviews…</p>}
      {data && (
        <>
          {data.canRequest && (
            <ReviewRequest incidentId={incidentId} refresh={refresh} />
          )}
          {data.reviews.map((r) => (
            <article key={r.id}>
              <h4>
                {r.status === 'PENDING'
                  ? 'Waiting for independent Command review'
                  : r.status === 'KEEP_RESERVATION'
                    ? 'Current reservation retained'
                    : 'Alternative referral proposed'}
              </h4>
              <p>{r.reason}</p>
              <p>Competing arrival specialty: {r.requirement}</p>
              <p>
                Requested by {r.requesterName} ·{' '}
                {new Date(r.createdAt).toLocaleString()}
              </p>
              {r.reviewedAt && (
                <>
                  <p>
                    Reviewed by {r.reviewerName} ·{' '}
                    {new Date(r.reviewedAt).toLocaleString()}
                  </p>
                  <p>{r.opinion}</p>
                  {r.alternativeName && (
                    <p>
                      Proposed facility: {r.alternativeName}. Contact the
                      receiving hospital and confirm acceptance and capacity
                      before any movement.
                    </p>
                  )}
                </>
              )}
            </article>
          ))}
          {!data.reviews.length && (
            <p>No capacity conflict has been reported for this response.</p>
          )}
          {data.reviews.some((r) => r.status === 'PENDING') && (
            <>
              <h4>Alternative hospitals for the competing arrival</h4>
              <p>
                Checked {new Date(data.checkedAt).toLocaleTimeString()}.
                Capacity is staff-reported and may change; confirm directly.
              </p>
              {!data.alternatives.length && (
                <p>
                  No matching reported bed is available within the search
                  radius. Contact Command and hospitals directly; this does not
                  mean no emergency care exists.
                </p>
              )}
              <ul>
                {data.alternatives.map((a) => (
                  <li key={a.resourceId}>
                    {a.hospitalName} · {a.available} reported available ·{' '}
                    {a.distanceKm.toFixed(1)} km straight-line · capacity
                    updated {new Date(a.reportedAt).toLocaleString()}
                  </li>
                ))}
              </ul>
            </>
          )}
          {data.canReview && (
            <ReviewDecision
              key={data.reviews.find((r) => r.status === 'PENDING')!.id}
              incidentId={incidentId}
              view={data}
              refresh={refresh}
            />
          )}
        </>
      )}
    </section>
  );
}
function ReviewRequest({
  incidentId,
  refresh,
}: {
  incidentId: string;
  refresh: () => void;
}) {
  const [clientKey, setClientKey] = useState(() => crypto.randomUUID());
  const [reason, setReason] = useState(''),
    [requirement, setRequirement] = useState('GENERAL');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/incidents/${incidentId}/capacity-review`, {
        method: 'POST',
        body: JSON.stringify({ clientKey, reason, requirement }),
      });
      setClientKey(crypto.randomUUID());
      setReason('');
      refresh();
    } catch (e) {
      setError((e as Error).message);
      refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={(e) => void submit(e)}>
      <label>
        Competing arrival specialty
        <select
          value={requirement}
          disabled={busy}
          onChange={(e) => setRequirement(e.target.value)}
        >
          {ClinicalRequirementSchema.shape.requirement.options.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <label>
        Capacity conflict and clinical coordination needed
        <textarea
          required
          minLength={10}
          maxLength={1000}
          value={reason}
          disabled={busy}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <p>
        Include necessary operational details only. Do not enter another
        patient's name or identifiers.
      </p>
      <Button disabled={busy || reason.trim().length < 10}>
        {busy ? 'Sending…' : 'Request independent second opinion'}
      </Button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
function ReviewDecision({
  incidentId,
  view,
  refresh,
}: {
  incidentId: string;
  view: View;
  refresh: () => void;
}) {
  const review = view.reviews.find((r) => r.status === 'PENDING')!;
  const [status, setStatus] = useState('KEEP_RESERVATION'),
    [opinion, setOpinion] = useState(''),
    [selected, setSelected] = useState(''),
    [coordinated, setCoordinated] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/incidents/${incidentId}/capacity-review/decision`, {
        method: 'POST',
        body: JSON.stringify({
          reviewId: review.id,
          version: review.version,
          status,
          opinion,
          alternativeResourceId:
            status === 'SEEK_ALTERNATIVE' ? selected : null,
          coordinated,
        }),
      });
      refresh();
    } catch (e) {
      setError((e as Error).message);
      setCoordinated(false);
      refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={(e) => void submit(e)}>
      <h4>Independent coordination review</h4>
      <label>
        Proposed plan
        <select
          value={status}
          disabled={busy}
          onChange={(e) => {
            setStatus(e.target.value);
            setCoordinated(false);
          }}
        >
          <option value="KEEP_RESERVATION">
            Retain reservation; coordinate the competing arrival directly
          </option>
          <option value="SEEK_ALTERNATIVE">
            Seek an alternative for the competing arrival
          </option>
        </select>
      </label>
      {status === 'SEEK_ALTERNATIVE' && (
        <label>
          Proposed alternative hospital
          <select
            value={selected}
            disabled={busy}
            onChange={(e) => {
              setSelected(e.target.value);
              setCoordinated(false);
            }}
          >
            <option value="">Select a reported available facility</option>
            {view.alternatives.map((a) => (
              <option key={a.resourceId} value={a.resourceId}>
                {a.hospitalName} · {a.available} beds ·{' '}
                {a.distanceKm.toFixed(1)} km
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Second opinion and next coordination steps
        <textarea
          required
          minLength={10}
          maxLength={1000}
          value={opinion}
          disabled={busy}
          onChange={(e) => {
            setOpinion(e.target.value);
            setCoordinated(false);
          }}
        />
      </label>
      <label>
        <input
          type="checkbox"
          checked={coordinated}
          disabled={busy}
          onChange={(e) => setCoordinated(e.target.checked)}
        />
        I discussed the clinical decision with the responsible hospital
        clinician. This records an operational plan; the current reservation
        stays in place and any alternative requires receiving acceptance.
      </label>
      <Button
        disabled={
          busy ||
          !coordinated ||
          opinion.trim().length < 10 ||
          (status === 'SEEK_ALTERNATIVE' &&
            !view.alternatives.some((a) => a.resourceId === selected))
        }
      >
        {busy ? 'Saving…' : 'Record second-opinion plan'}
      </Button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
