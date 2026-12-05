import { useEffect, useState } from 'react';
import { HealthSchema, ReadinessSchema, type Readiness } from '@resq/shared';
import { Button } from '../components/ui/button';
export function FoundationStatus() {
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
        <span className="system-label">System status</span>
      </header>
      <main>
        <div className="eyebrow">RESQ GRID / CONNECTION STATUS</div>
        <h1>
          A connected response
          <br />
          <span>starts with a solid base.</span>
        </h1>
        <p className="intro">
          Check your service connections before returning to your workspace.
        </p>
        <section className="panel" aria-labelledby="services-title">
          <div className="panel-heading">
            <div>
              <div className="eyebrow">CONNECTION OVERVIEW</div>
              <h2 id="services-title">Service connections</h2>
            </div>
            <Button onClick={() => void refresh()} disabled={loading}>
              {loading ? 'Checking…' : 'Check again'}
            </Button>
          </div>
          <div className="services" aria-live="polite">
            {[
              ['Frontend', 'Your browser connection', true, '5173'],
              ['Backend', 'Account and workspace access', api, '4000'],
              [
                'Database',
                'Secure data connection',
                ready?.checks.database ?? false,
                '5432',
              ],
              [
                'Intelligence',
                'Intelligence service',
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
                ? 'All connections are available.'
                : 'Some connections need attention. Please try again or contact your administrator.'}
          </p>
        </section>
        <aside>
          <span className="eyebrow">NEED HELP?</span>
          <p>
            If a connection is unavailable, contact your workspace
            administrator.
          </p>
        </aside>
      </main>
      <footer>
        RESQ Grid 2.0 <span>Connecting the journey to care</span>
      </footer>
    </div>
  );
}
