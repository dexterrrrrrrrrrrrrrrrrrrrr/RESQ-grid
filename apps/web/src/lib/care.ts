import { realtimeOptions } from './realtime-options';
import { saveSnapshot, readSnapshot } from './offline';
import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  IncidentListSchema,
  NetworkSchema,
  type Incident,
  type Network,
} from '@resq/shared';
import { useSession } from './session';
import { api, HttpError, NetworkError } from './api';
const emptyNetwork: Network = { hospitals: [], ambulances: [] };
interface Snapshot {
  owner: string;
  incidents: Incident[];
  network: Network;
  syncedAt: number;
}
interface RefreshJob {
  controller: AbortController;
  promise: Promise<void>;
  again: boolean;
}
export function useCare() {
  const { user, setUser } = useSession();
  const currentUser = useRef(user);
  currentUser.current = user;
  const role = user?.role,
    userId = user?.id;
  const owner = `${userId}:${role}`;
  const currentRequest = useRef<RefreshJob | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [storageWarning, setStorageWarning] = useState('');
  const [connected, setConnected] = useState(false);
  const refresh = useCallback((): Promise<void> => {
    if (!userId || !role) return Promise.resolve();
    // Keep a running read alive. Coalesce a burst of changes into one follow-up.
    if (currentRequest.current) {
      currentRequest.current.again = true;
      return currentRequest.current.promise;
    }
    const job: RefreshJob = {
      controller: new AbortController(),
      promise: Promise.resolve(),
      again: false,
    };
    currentRequest.current = job;
    setRefreshing(true);
    job.promise = Promise.resolve()
      .then(async () => {
        do {
          job.again = false;
          const signal = AbortSignal.any([
            job.controller.signal,
            AbortSignal.timeout(10000),
          ]);
          try {
            const [requests, resources] = await Promise.all([
              api<unknown>('/incidents', { signal }),
              role === 'CITIZEN'
                ? Promise.resolve(emptyNetwork)
                : api<unknown>('/network', { signal }),
            ]);
            if (job.controller.signal.aborted) return;
            // Validate both responses before publishing either half of a snapshot.
            const incidents = IncidentListSchema.parse(requests),
              network = NetworkSchema.parse(resources);
            setSnapshot({ owner, incidents, network, syncedAt: Date.now() });
            setError('');
            const snapshotUser = currentUser.current;
            if (snapshotUser?.id === userId && snapshotUser.role === role) {
              try {
                await saveSnapshot(snapshotUser, incidents, network);
                if (!job.controller.signal.aborted) setStorageWarning('');
              } catch {
                if (!job.controller.signal.aborted)
                  setStorageWarning(
                    'Live information loaded, but this device could not save an offline copy.',
                  );
              }
            }
          } catch (err) {
            if (job.controller.signal.aborted) return;
            if (err instanceof HttpError && [401, 403].includes(err.status)) {
              setSnapshot(null);
              if (err.status === 401) setUser(null);
            } else if (
              err instanceof NetworkError ||
              (err instanceof HttpError && err.status >= 500)
            ) {
              const cached = await readSnapshot(userId, role).catch(() => null);
              if (job.controller.signal.aborted) return;
              if (cached)
                setSnapshot((current) =>
                  current?.owner === owner && current.syncedAt >= cached.savedAt
                    ? current
                    : {
                        owner,
                        incidents: cached.incidents,
                        network: cached.network,
                        syncedAt: cached.savedAt,
                      },
                );
            }
            setError(
              'Latest sync failed. Displayed information may be out of date. We will retry automatically; you can also retry now.',
            );
          } finally {
            if (!job.controller.signal.aborted) setLoading(false);
          }
        } while (job.again && !job.controller.signal.aborted);
      })
      .finally(() => {
        if (currentRequest.current === job) {
          currentRequest.current = null;
          if (!job.controller.signal.aborted) setRefreshing(false);
        }
      });
    return job.promise;
  }, [role, setUser, userId, owner]);
  useEffect(() => {
    if (!userId) return;
    setLoading(true);
    setConnected(false);
    setError('');
    setStorageWarning('');
    void refresh();
    const socket = io(realtimeOptions);
    socket.on('connect', () => {
      setConnected(true);
      void refresh();
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => setConnected(false));
    socket.on('network:changed', () => {
      window.dispatchEvent(new Event('resq-network-update'));
      void refresh();
    });
    socket.on('incident:changed', (event: { id: string }) => {
      window.dispatchEvent(
        new CustomEvent('resq-incident-update', { detail: event.id }),
      );
      void refresh();
    });
    const resume = () => {
      if (document.visibilityState !== 'hidden') void refresh();
    };
    const offline = () => {
      setConnected(false);
      setError(
        'Connection lost. Displayed information may be out of date. Reconnecting automatically.',
      );
    };
    window.addEventListener('online', resume);
    window.addEventListener('offline', offline);
    window.addEventListener('focus', resume);
    document.addEventListener('visibilitychange', resume);
    const timer = setInterval(() => void refresh(), 15000);
    return () => {
      clearInterval(timer);
      currentRequest.current?.controller.abort();
      currentRequest.current = null;
      socket.disconnect();
      window.removeEventListener('online', resume);
      window.removeEventListener('offline', offline);
      window.removeEventListener('focus', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [userId, refresh]);
  const owned = snapshot?.owner === owner ? snapshot : null;
  return {
    incidents: owned?.incidents ?? [],
    network: owned?.network ?? emptyNetwork,
    loading,
    refreshing,
    error,
    storageWarning,
    lastSyncedAt: owned?.syncedAt ?? null,
    live: connected && !!owned && !error,
    refresh,
  };
}
