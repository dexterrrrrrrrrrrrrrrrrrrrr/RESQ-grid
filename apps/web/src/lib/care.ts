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
export function useCare() {
  const { user, setUser } = useSession();
  const currentRequest = useRef<AbortController | null>(null);
  const role = user?.role;
  const userId = user?.id;
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [network, setNetwork] = useState<Network>({
    hospitals: [],
    ambulances: [],
  });
  const [loading, setLoading] = useState(true);
  const [dataOwner, setDataOwner] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [live, setLive] = useState(false);
  const refresh = useCallback(async () => {
    currentRequest.current?.abort();
    const controller = new AbortController();
    currentRequest.current = controller;
    try {
      const [requests, resources] = await Promise.all([
        api<unknown>('/incidents', { signal: controller.signal }),
        role === 'CITIZEN'
          ? Promise.resolve({ hospitals: [], ambulances: [] })
          : api<unknown>('/network', { signal: controller.signal }),
      ]);
      if (controller.signal.aborted) return;
      setDataOwner(userId ?? null);
      setIncidents(IncidentListSchema.parse(requests));
      setNetwork(NetworkSchema.parse(resources));
      if (user)
        await saveSnapshot(
          user,
          IncidentListSchema.parse(requests),
          NetworkSchema.parse(resources),
        );
      if (!controller.signal.aborted) setError('');
    } catch (err) {
      if (controller.signal.aborted) return;
      const cached =
        err instanceof NetworkError && userId
          ? await readSnapshot(userId).catch(() => null)
          : null;
      if (controller.signal.aborted) return;
      if (cached) {
        setDataOwner(userId ?? null);
        setIncidents(cached.incidents);
        setNetwork(cached.network);
        setError(
          `Offline information saved ${new Date(cached.savedAt).toLocaleString()}. Availability may have changed.`,
        );
        return;
      }
      if (err instanceof HttpError && err.status === 401) setUser(null);
      else
        setError(
          'We could not load the latest response information. Please try again.',
        );
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [role, setUser, userId, user]);
  useEffect(() => {
    if (!userId) return;
    void refresh();
    const socket = io({ path: '/api/socket.io', withCredentials: true });
    socket.on('connect', () => {
      setLive(true);
      void refresh();
    });
    socket.on('disconnect', () => setLive(false));
    socket.on('connect_error', () => setLive(false));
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
    const timer = setInterval(() => void refresh(), 15000);
    return () => {
      clearInterval(timer);
      currentRequest.current?.abort();
      socket.disconnect();
    };
  }, [userId, refresh]);
  return {
    incidents: dataOwner === userId ? incidents : [],
    network: dataOwner === userId ? network : { hospitals: [], ambulances: [] },
    loading,
    error,
    live,
    refresh,
  };
}
