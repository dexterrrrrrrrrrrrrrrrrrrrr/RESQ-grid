import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { useLocation } from 'react-router';
import {
  TrackingLinkSchema,
  SharedTrackingSchema,
  StatusLabels,
} from '@resq/shared';
import { api, HttpError } from '../lib/api';
import { Button } from './ui/button';
import { Brand } from './Brand';
type LinkInfo = z.infer<typeof TrackingLinkSchema>;
export function TrustedTracking({
  incidentId,
  closed,
}: {
  incidentId: string;
  closed: boolean;
}) {
  const [links, setLinks] = useState<LinkInfo[]>([]),
    [hours, setHours] = useState(1),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [created, setCreated] = useState<{ id: string; url: string } | null>(
      null,
    ),
    [copied, setCopied] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void api(`/incidents/${incidentId}/tracking-links`, {
      signal: controller.signal,
    })
      .then((rows) => setLinks(z.array(TrackingLinkSchema).parse(rows)))
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [incidentId]);
  async function create() {
    setBusy(true);
    setError('');
    setCreated(null);
    setCopied(false);
    try {
      const result = z
        .object({ ...TrackingLinkSchema.shape, token: z.string() })
        .parse(
          await api(`/incidents/${incidentId}/tracking-links`, {
            method: 'POST',
            body: JSON.stringify({ hours }),
          }),
        );
      setLinks((previous) => [TrackingLinkSchema.parse(result), ...previous]);
      setCreated({
        id: result.id,
        url: `${window.location.origin}/track#${result.token}`,
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function revoke(id: string) {
    setBusy(true);
    setError('');
    try {
      await api(`/incidents/${incidentId}/tracking-links/${id}/revoke`, {
        method: 'POST',
        body: '{}',
      });
      setLinks((previous) => previous.filter((link) => link.id !== id));
      if (created?.id === id) setCreated(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="trusted-tracking" aria-label="Trusted-contact tracking">
      <h3>Keep someone you trust informed</h3>
      <p>
        A private link shows response status, status times and the receiving
        hospital. It excludes your name, SOS details, messages, clinical records
        and precise locations. Anyone holding the link can open or forward it.
        Share it only with someone you trust.
      </p>
      {!closed && (
        <div className="care-controls">
          <label>
            Link expires after
            <select
              value={hours}
              disabled={busy}
              onChange={(e) => setHours(Number(e.target.value))}
            >
              <option value={1}>1 hour</option>
              <option value={6}>6 hours</option>
              <option value={24}>24 hours</option>
            </select>
          </label>
          <Button type="button" disabled={busy} onClick={() => void create()}>
            Create private tracking link
          </Button>
        </div>
      )}
      {created && (
        <div>
          <label>
            Private link — copy before leaving this page
            <input
              readOnly
              value={created.url}
              onFocus={(e) => e.target.select()}
            />
          </label>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (!navigator.clipboard) {
                setError('Select and copy the link above.');
                return;
              }
              void navigator.clipboard
                ?.writeText(created.url)
                .then(() => setCopied(true))
                .catch(() => setError('Select and copy the link above.'));
            }}
          >
            {copied ? 'Copied' : 'Copy tracking link'}
          </Button>
          <p>No message has been sent automatically.</p>
        </div>
      )}
      {links.length > 0 && (
        <ul>
          {links.map((link) => (
            <li key={link.id}>
              Link created {new Date(link.createdAt).toLocaleTimeString()} ·
              expires {new Date(link.expiresAt).toLocaleString()}{' '}
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => void revoke(link.id)}
              >
                Revoke link
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p className="input-note">
        Revoke a link to stop future access. Already viewed information cannot
        be recalled. Your phone/contact must be able to reach this website; a
        localhost link only works on this Mac.
      </p>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
type Shared = z.infer<typeof SharedTrackingSchema>;
export function SharedTracking() {
  const token = useLocation().hash.slice(1);
  const [data, setData] = useState<Shared | null>(null),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true);
  const retry = useRef<() => void>(() => {});
  useEffect(() => {
    setData(null);
    setError('');
    setLoading(true);
    let active = true,
      pending: AbortController | null = null,
      unavailable = false,
      expiresAt = Infinity;
    async function load() {
      if (pending || unavailable) return;
      const controller = new AbortController();
      pending = controller;
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch('/api/tracking/view', {
          method: 'POST',
          credentials: 'omit',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
          signal: controller.signal,
        });
        if (!response.ok)
          throw new HttpError(
            response.status,
            response.status === 404
              ? 'This link is unavailable, expired or revoked.'
              : 'Tracking cannot refresh right now.',
          );
        const result = SharedTrackingSchema.parse(await response.json());
        if (active) {
          expiresAt = new Date(result.expiresAt).getTime();
          if (Date.now() >= expiresAt) {
            setData(null);
            setError('This tracking link has expired.');
            unavailable = true;
          } else {
            setData(result);
            setError('');
          }
        }
      } catch (e) {
        if (active) {
          if (e instanceof HttpError && e.status === 404) {
            setData(null);
            unavailable = true;
          }
          setError(
            e instanceof HttpError
              ? e.message
              : 'Connection interrupted. Any displayed status is the last received update.',
          );
        }
      } finally {
        clearTimeout(timeout);
        pending = null;
        if (active) setLoading(false);
      }
    }
    retry.current = () => void load();
    void load();
    const interval = setInterval(() => {
      if (dataExpired()) {
        setData(null);
        setError('This tracking link has expired.');
        unavailable = true;
      } else void load();
    }, 15000);
    // Server is authoritative; this local bound also removes stale data during an outage.
    function dataExpired() {
      return Date.now() >= expiresAt;
    }
    const original = retry.current;
    window.addEventListener('online', original);
    window.addEventListener('focus', original);
    return () => {
      active = false;
      pending?.abort();
      clearInterval(interval);
      window.removeEventListener('online', original);
      window.removeEventListener('focus', original);
    };
  }, [token]);
  return (
    <div className="sos-page">
      <header className="sos-header">
        <Brand />
      </header>
      <main className="sos-main">
        <section className="sos-card">
          <span className="eyebrow">TRUSTED-CONTACT TRACKING</span>
          <h1>Follow their response</h1>
          <p>
            Read-only updates shared by the person who requested help. Keep this
            private link confidential.
          </p>
          {loading && <p role="status">Checking response status…</p>}
          {error && <p role="alert">{error}</p>}
          {data && (
            <>
              <h2>{StatusLabels[data.status]}</h2>
              <p>
                Receiving hospital: {data.hospital ?? 'Awaiting assignment'}
              </p>
              <p>
                Last checked: {new Date(data.checkedAt).toLocaleString()}.
                Refreshes every 15 seconds.
              </p>
              <p>Link expires: {new Date(data.expiresAt).toLocaleString()}</p>
              <ol className="sos-timeline">
                {data.timeline.map((event, i) => (
                  <li key={`${event.at}-${i}`}>
                    <strong>{StatusLabels[event.status]}</strong>
                    <time dateTime={event.at}>
                      {new Date(event.at).toLocaleString()}
                    </time>
                  </li>
                ))}
              </ol>
            </>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => retry.current()}
          >
            Check latest status
          </Button>
          <p>This page cannot send SOS, contact 112 or change a response.</p>
        </section>
      </main>
    </div>
  );
}
