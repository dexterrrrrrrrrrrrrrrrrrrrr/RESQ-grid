import { lazy, Suspense, useState, type FormEvent } from 'react';
import { CoverageResultSchema } from '@resq/shared';
import type { z } from 'zod';
import { api } from '../lib/api';
import { useCare } from '../lib/care';
import { Button } from '../components/ui/button';
import { Freshness } from '../components/Freshness';
const ResponseMap = lazy(() => import('../components/ResponseMap'));
export function CoverageWorkspace() {
  const { network, error: networkError } = useCare();
  const [result, setResult] = useState<z.infer<
    typeof CoverageResultSchema
  > | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    setResult(null);
    try {
      setResult(
        CoverageResultSchema.parse(
          await api('/coverage', {
            method: 'POST',
            body: JSON.stringify({ responseMinutes: Number(f.get('minutes')) }),
          }),
        ),
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Could not calculate coverage.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">COMMAND CENTER</span>
          <h1>Coverage & network readiness</h1>
          <p>Review idle crew positioning against recent recorded demand.</p>
        </div>
      </div>
      {(error || networkError) && (
        <p className="form-error" role="alert">
          {error || networkError}
        </p>
      )}
      <section className="workspace-card settings-card">
        <h2>Where could an idle crew help more?</h2>
        <p>
          Compare one move to a registered hospital post. Confirm parking access
          and crew readiness before giving an instruction.
        </p>
        <form className="care-controls" onSubmit={submit}>
          <label>
            Response window
            <select name="minutes" defaultValue="10">
              {[5, 10, 15, 20, 30].map((n) => (
                <option key={n} value={n}>
                  {n} minutes
                </option>
              ))}
            </select>
          </label>
          <Button disabled={busy}>
            {busy ? 'Checking road times…' : 'Calculate coverage'}
          </Button>
        </form>
        {result && (
          <div aria-live="polite">
            <p>
              Calculated {new Date(result.generatedAt).toLocaleString()}.
              Recalculate after network changes.
            </p>
            <p>
              {result.sampleSize} recorded requests · {result.crewCount}{' '}
              eligible crews · {result.postCount} candidate posts
            </p>
            {result.calculated && (
              <h3>
                Requests within {result.responseMinutes} minutes:{' '}
                {result.baselinePercent}% → {result.proposedPercent}%
              </h3>
            )}
            {result.moves.map((m) => (
              <article key={m.ambulanceId}>
                <h3>
                  {m.label} → {m.hospital}
                </h3>
                <p>
                  Estimated relocation: {m.travelMinutes} minutes. Coverage
                  assumes arrival at this post; it does not describe coverage
                  during the move.
                </p>
              </article>
            ))}
            {result.warnings.map((w) => (
              <p key={w}>{w}</p>
            ))}
            {result.moves.length > 0 && (
              <Suspense fallback={<p>Loading map…</p>}>
                <ResponseMap
                  points={result.moves.map((m) => ({
                    id: m.hospitalId,
                    title: m.hospital,
                    latitude: m.latitude,
                    longitude: m.longitude,
                    tone: 'hospital',
                  }))}
                />
              </Suspense>
            )}
          </div>
        )}
      </section>
      <section className="workspace-card settings-card">
        <h2>Network freshness</h2>
        <p>
          GPS needs an update within 2 minutes. Capacity updates older than 15
          minutes need verification. These are review thresholds; a recent
          report does not guarantee availability.
        </p>
        {network.ambulances.map((a) => (
          <article className="care-patient" key={a.id}>
            <h3>
              {a.label} · {a.status.toLowerCase()}
            </h3>
            <Freshness at={a.locationAt} minutes={2} paused={!a.sharing} />
          </article>
        ))}
        {network.hospitals.map((h) => (
          <article className="care-patient" key={h.id}>
            <h3>{h.name}</h3>
            {h.resources.map((r) => (
              <div key={r.id}>
                <p>
                  {r.available} available · {r.reserved} reserved · {r.occupied}{' '}
                  occupied
                </p>
                <Freshness at={r.updatedAt} />
              </div>
            ))}
          </article>
        ))}
        {!network.ambulances.length && !network.hospitals.length && (
          <p>
            No live resources are registered yet. Invite your crews and hospital
            teammates to get started.
          </p>
        )}
      </section>
    </>
  );
}
