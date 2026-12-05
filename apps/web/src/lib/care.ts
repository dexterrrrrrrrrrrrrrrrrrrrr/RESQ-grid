import { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import {
  IncidentListSchema,
  NetworkSchema,
  type Incident,
  type Network,
} from '@resq/shared';
import { useSession } from './session';
import { api, HttpError } from './api';
export function useCare() {
  const { user, setUser } = useSession();
  const role = user?.role;
  const userId = user?.id;
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [network, setNetwork] = useState<Network>({
    hospitals: [],
    ambulances: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [live, setLive] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const [requests, resources] = await Promise.all([
        api<unknown>('/incidents'),
        role === 'CITIZEN'
          ? Promise.resolve({ hospitals: [], ambulances: [] })
          : api<unknown>('/network'),
      ]);
      setIncidents(IncidentListSchema.parse(requests));
      setNetwork(NetworkSchema.parse(resources));
      setError('');
    } catch (err) {
      if (err instanceof HttpError && err.status === 401) setUser(null);
      else
        setError(
          'We could not load the latest response information. Please try again.',
        );
    } finally {
      setLoading(false);
    }
  }, [role, setUser]);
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
    socket.on('incident:changed', () => {
      void refresh();
    });
    return () => {
      socket.disconnect();
    };
  }, [userId, refresh]);
  return { incidents, network, loading, error, live, refresh };
}
