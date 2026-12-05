import { useEffect, useState } from 'react';
import { HealthSchema, ReadinessSchema, type Readiness } from '@resq/shared';
import { Button } from './components/ui/button';
export function App() {
  const [ready, setReady] = useState<Readiness | null>(null);
  const [api, setApi] = useState(false);
  const [loading, setLoading] = useState(true);
  async function refresh(signal?: AbortSignal) {
    setLoading(true);
    try {
      const health = await fetch('/api/health', { signal });
      setApi(
        health.ok && HealthSchema.parse(await health.json()).service === 'api',
      );
      const response = await fetch('/api/ready', { signal });
      setReady(ReadinessSchema.parse(await response.json()));
    } catch {
      if (!signal?.aborted) {
        setApi(false);
        setReady(null);
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => controller.abort();
  }, []);
  return (
    <div className="shell">
      <header>
        <a href="/" className="brand">
          <span className="mark" aria-hidden="true">
            +
          </span>{' '}
          RESQ<span className="font-normal">GRID</span>
          <span className="version">2.0</span>
        </a>
        <span className="practice">Practice prototype</span>
      </header>
      <main>
        <div className="eyebrow">PHASE 00 / PROJECT FOUNDATION</div>
        <h1>
          A connected response
          <br />
          <span>starts with a solid base.</span>
        </h1>
        <p className="intro">
          The local foundation for RESQ Grid. Check the services below before
          moving to authentication and the four portals.
        </p>
        <section className="panel" aria-labelledby="services-title">
          <div className="panel-heading">
            <div>
              <div className="eyebrow">LOCAL WORKSPACE</div>
              <h2 id="services-title">Foundation services</h2>
            </div>
            <Button onClick={() => void refresh()} disabled={loading}>
              {loading ? 'Checking…' : 'Check again'}
            </Button>
          </div>
          <div className="services" aria-live="polite">
            {[
              ['Frontend', 'React · Vite · TypeScript', true, '5173'],
              ['Backend', 'Express · TypeScript', api, '4000'],
              [
                'Database',
                'PostgreSQL · Prisma',
                ready?.checks.database ?? false,
                '5432',
              ],
              [
                'Intelligence',
                'FastAPI · Python scaffold',
                ready?.checks.intelligence ?? false,
                '8000',
              ],
            ].map(([name, detail, ok, port]) => (
              <div className="service" key={String(name)}>
                <div>
                  <h3>{name}</h3>
                  <p>{detail}</p>
                </div>
                <span className="port">:{port}</span>
                <span className={`status ${ok ? 'online' : ''}`}>
                  {loading ? 'Checking' : ok ? 'Available' : 'Unavailable'}
                </span>
              </div>
            ))}
          </div>
          <p className="footnote">
            {loading
              ? 'Reading service health…'
              : ready?.status === 'ready'
                ? 'All dependencies responded. Ready for the Phase 0 review.'
                : 'Start the local services, then check again. An unavailable service is not a completed checkpoint.'}
          </p>
        </section>
        <aside>
          <span className="eyebrow">NEXT CHECKPOINT</span>
          <p>
            Review Phase 0 results before starting Phase 1. Authentication and
            emergency coordination are planned; they are not available yet.
          </p>
        </aside>
      </main>
      <footer>
        RESQ Grid 2.0 <span>Local development · No real patient data</span>
      </footer>
    </div>
  );
}
