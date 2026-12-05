import { useEffect, useState } from 'react';
import { useSession } from '../lib/session';
import {
  clearOffline,
  enableOffline,
  offlineEnabled,
  offlineDb,
  flushOutbox,
  type PendingOperation,
} from '../lib/offline';
import { Button } from './ui/button';
export function OfflineStatus() {
  const { user } = useSession();
  const [shell, setShell] = useState('Checking offline reload support…');
  useEffect(() => {
    if (!import.meta.env.PROD) {
      setShell('Offline reload requires the built product preview.');
      return;
    }
    if (!('serviceWorker' in navigator)) {
      setShell(
        'This browser does not support offline reload. Use a browser with service worker support.',
      );
      return;
    }
    const check = () =>
      setShell(
        navigator.serviceWorker.controller
          ? 'App is ready to reopen offline.'
          : 'Offline reload is preparing. Keep this page open until ready.',
      );
    check();
    navigator.serviceWorker.addEventListener('controllerchange', check);
    void navigator.serviceWorker
      .getRegistration()
      .then(check)
      .catch(() => setShell('Offline reload is unavailable in this browser.'));
    return () =>
      navigator.serviceWorker.removeEventListener('controllerchange', check);
  }, []);
  const [enabled, setEnabled] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [items, setItems] = useState<PendingOperation[]>([]);
  const [error, setError] = useState('');
  const [idle, setIdle] = useState(false);
  const id = user?.id;
  useEffect(() => {
    if (!id) return;
    const load = () => {
      void Promise.all([
        offlineEnabled(id),
        offlineDb.outbox.where('ownerId').equals(id).toArray(),
      ])
        .then(([on, ops]) => {
          setEnabled(on);
          setItems(ops);
        })
        .catch(() =>
          setError('Offline storage is unavailable in this browser.'),
        );
    };
    const network = (e: Event) => setOnline((e as CustomEvent<boolean>).detail);
    let active = true;
    const probe = async () => {
      try {
        const response = await fetch('/api/ready', {
          cache: 'no-store',
          signal: AbortSignal.timeout(3000),
        });
        const data = await response.json();
        if (active) setOnline(response.ok && data.status === 'ready');
      } catch {
        if (active) setOnline(false);
      }
    };
    const connected = () => void probe();
    void probe();
    const heartbeat = setInterval(() => void probe(), 15000);
    const disconnected = () => setOnline(false);
    load();
    window.addEventListener('resq-outbox', load);
    window.addEventListener('resq-network', network);
    window.addEventListener('online', connected);
    window.addEventListener('offline', disconnected);
    return () => {
      active = false;
      clearInterval(heartbeat);
      window.removeEventListener('resq-outbox', load);
      window.removeEventListener('resq-network', network);
      window.removeEventListener('online', connected);
      window.removeEventListener('offline', disconnected);
    };
  }, [id]);
  useEffect(() => {
    if (!user || !enabled || !online) return;
    const sync = () => {
      void flushOutbox(user).catch(() => {});
    };
    sync();
    const timer = setInterval(sync, 15000);
    return () => clearInterval(timer);
  }, [user, enabled, online]);
  if (!user) return null;
  async function toggle() {
    setError('');
    try {
      if (enabled) {
        if (
          items.length &&
          !window.confirm(
            'Discard unsent updates and remove offline data from this device?',
          )
        )
          return;
        await clearOffline(user!.id);
      } else await enableOffline(user!);
      setEnabled(!enabled);
    } catch {
      setError('Offline storage could not be changed.');
    }
  }
  async function retry() {
    setIdle(true);
    setError('');
    try {
      await flushOutbox(user!);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setIdle(false);
    }
  }
  return (
    <div className={`offline-status ${online ? '' : 'disconnected'}`}>
      <div>
        <strong>{online ? 'Connected' : 'Connection unavailable'}</strong>
        <span>
          {items.length
            ? `${items.length} updates saved on this device · not all delivered`
            : enabled
              ? 'Offline storage enabled on this device'
              : 'Offline storage disabled'}
        </span>
      </div>
      <details>
        <summary>Offline & sync</summary>
        <p>
          Opt in to store your last response information and unsent SOS/status
          updates on this device for up to 24 hours. Avoid enabling this on a
          shared device. Dispatch and bed changes always require a live
          connection.
        </p>
        <p role="status">{shell}</p>
        <Button variant="outline" onClick={() => void toggle()}>
          {enabled ? 'Remove offline data' : 'Enable offline storage'}
        </Button>
        {items.length > 0 && (
          <>
            <Button
              variant="outline"
              disabled={idle}
              onClick={() => void retry()}
            >
              Sync pending updates
            </Button>
            <ul>
              {items.map((op) => (
                <li key={op.id}>
                  <strong>
                    {op.path === '/incidents' ? 'Unsent SOS' : 'Status update'}
                  </strong>{' '}
                  ·{' '}
                  {op.state === 'review' ? op.message : 'Waiting for delivery'}
                  {op.state === 'review' && (
                    <button
                      onClick={() => {
                        void offlineDb.outbox
                          .delete(op.id)
                          .then(() =>
                            window.dispatchEvent(new Event('resq-outbox')),
                          );
                      }}
                    >
                      Dismiss saved update
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </details>
    </div>
  );
}
