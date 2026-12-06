import Dexie, { type EntityTable } from 'dexie';
import {
  PublicUserSchema,
  type PublicUser,
  type Incident,
  type Network,
  IncidentListSchema,
  NetworkSchema,
  CreateIncidentSchema,
  EmergencyStatusSchema,
} from '@resq/shared';
import { z } from 'zod';
import { api, HttpError, NetworkError } from './api';
export interface PendingOperation {
  id: string;
  ownerId: string;
  path: string;
  body: unknown;
  createdAt: number;
  state: 'pending' | 'review';
  message: string;
}
interface Setting {
  id: string;
  profile: PublicUser;
  expires: number;
}
interface Snapshot {
  id: string;
  role: PublicUser['role'];
  incidents: Incident[];
  network: Network;
  savedAt: number;
}
export const offlineDb = new Dexie('resq-private-offline') as Dexie & {
  settings: EntityTable<Setting, 'id'>;
  snapshots: EntityTable<Snapshot, 'id'>;
  outbox: EntityTable<PendingOperation, 'id'>;
};
offlineDb.version(1).stores({
  settings: 'id',
  snapshots: 'id',
  outbox: 'id,ownerId,createdAt,state',
});
const announce = () => {
  if (typeof window !== 'undefined')
    window.dispatchEvent(new Event('resq-outbox'));
};
export async function enableOffline(user: PublicUser) {
  await offlineDb.settings.put({
    id: user.id,
    profile: user,
    expires: Date.now() + 86400000,
  });
  localStorage.setItem('resq-offline-owner', user.id);
  announce();
}
export async function offlineEnabled(id: string) {
  const setting = await offlineDb.settings.get(id);
  if (setting && setting.expires <= Date.now()) {
    await clearOffline(id);
    return false;
  }
  return !!setting;
}
export async function cachedProfile() {
  const id = localStorage.getItem('resq-offline-owner');
  if (!id) return null;
  const setting = await offlineDb.settings.get(id);
  if (!setting) return null;
  if (setting.expires < Date.now()) {
    await clearOffline(id);
    return null;
  }
  return PublicUserSchema.parse(setting.profile);
}
export async function clearOffline(id: string) {
  await offlineDb.transaction(
    'rw',
    [offlineDb.settings, offlineDb.snapshots, offlineDb.outbox],
    async () => {
      await offlineDb.settings.delete(id);
      await offlineDb.snapshots.delete(id);
      await offlineDb.outbox.where('ownerId').equals(id).delete();
    },
  );
  if (localStorage.getItem('resq-offline-owner') === id)
    localStorage.removeItem('resq-offline-owner');
  announce();
}
export async function saveSnapshot(
  user: PublicUser,
  incidents: Incident[],
  network: Network,
) {
  await offlineDb.transaction(
    'rw',
    [offlineDb.settings, offlineDb.snapshots, offlineDb.outbox],
    async () => {
      const setting = await offlineDb.settings.get(user.id);
      if (!setting) return;
      if (setting.expires <= Date.now() || setting.profile.role !== user.role) {
        await clearOffline(user.id);
        return;
      }
      await offlineDb.settings.put({
        id: user.id,
        profile: user,
        expires: Date.now() + 86400000,
      });
      await offlineDb.snapshots.put({
        id: user.id,
        role: user.role,
        incidents,
        network,
        savedAt: Date.now(),
      });
    },
  );
}
export async function readSnapshot(id: string, role: PublicUser['role']) {
  if (!(await offlineEnabled(id))) return null;
  const data = await offlineDb.snapshots.get(id);
  // Legacy snapshots without a recorded role require a fresh authenticated sync.
  if (!data || data.role !== role || Date.now() - data.savedAt > 86400000)
    return null;
  return {
    ...data,
    incidents: IncidentListSchema.parse(data.incidents),
    network: NetworkSchema.parse(data.network),
  };
}
export async function queueOperation(
  ownerId: string,
  path: string,
  body: unknown,
) {
  if (!(await offlineEnabled(ownerId)))
    throw new Error(
      'Enable offline storage before saving unsent requests on this device.',
    );
  let id: string;
  if (path === '/incidents') {
    const input = CreateIncidentSchema.parse(body);
    id = input.requestKey;
  } else if (/^\/incidents\/[^/]+\/status$/.test(path)) {
    const input = z
      .object({
        mutationKey: z.string().uuid(),
        expectedStatus: EmergencyStatusSchema,
        status: EmergencyStatusSchema,
      })
      .parse(body);
    id = input.mutationKey;
  } else throw new Error('This action requires a live connection.');
  await offlineDb.transaction(
    'rw',
    [offlineDb.settings, offlineDb.outbox],
    async () => {
      const setting = await offlineDb.settings.get(ownerId);
      if (!setting || setting.expires <= Date.now())
        throw new Error(
          'Enable offline storage before saving unsent requests on this device.',
        );
      const existing = await offlineDb.outbox.get(id);
      if (existing) {
        if (
          existing.ownerId !== ownerId ||
          existing.path !== path ||
          JSON.stringify(existing.body) !== JSON.stringify(body)
        )
          throw new Error('This operation reference is already in use.');
        return;
      }
      if (
        (await offlineDb.outbox.where('ownerId').equals(ownerId).count()) >= 100
      )
        throw new Error(
          'Your offline queue is full. Reconnect and review saved updates.',
        );
      await offlineDb.outbox.put({
        id,
        ownerId,
        path,
        body,
        createdAt: Date.now(),
        state: 'pending',
        message: '',
      });
    },
  );
  announce();
}
export async function submitDurable(
  user: PublicUser,
  path: string,
  body: unknown,
) {
  try {
    return {
      queued: false,
      data: await api(path, { method: 'POST', body: JSON.stringify(body) }),
    };
  } catch (error) {
    if (!(error instanceof NetworkError)) throw error;
    await queueOperation(user.id, path, body);
    return { queued: true };
  }
}
let syncing = false;
export async function flushOutbox(user: PublicUser) {
  if (syncing) return;
  syncing = true;
  try {
    const session = await api<{ user: unknown } | null>('/auth/get-session');
    if (!session || PublicUserSchema.parse(session.user).id !== user.id) return;
    const operations = (
      await offlineDb.outbox.where('ownerId').equals(user.id).toArray()
    )
      .filter((o) => o.state === 'pending')
      .sort((a, b) => a.createdAt - b.createdAt);
    for (const op of operations) {
      if (Date.now() - op.createdAt > 86400000) {
        await offlineDb.outbox.update(op.id, {
          body: {},
          state: 'review',
          message:
            'Expired after 24 hours. Recheck whether assistance is still needed.',
        });
        announce();
        continue;
      }
      try {
        await api(op.path, { method: 'POST', body: JSON.stringify(op.body) });
        await offlineDb.outbox.delete(op.id);
        announce();
        if (typeof window !== 'undefined')
          window.dispatchEvent(new Event('resq-delivered'));
      } catch (error) {
        if (
          error instanceof NetworkError ||
          (error instanceof HttpError && error.status >= 500)
        )
          break;
        if (error instanceof HttpError && error.status === 401) break;
        await offlineDb.outbox.update(op.id, {
          state: 'review',
          message: error instanceof Error ? error.message : 'Review required.',
        });
        announce();
      }
    }
  } finally {
    syncing = false;
  }
}
