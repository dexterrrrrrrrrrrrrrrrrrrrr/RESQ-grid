import 'fake-indexeddb/auto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import {
  offlineDb,
  queueOperation,
  readSnapshot,
  saveSnapshot,
} from '../apps/web/src/lib/offline';
const user = {
  id: 'offline-test-owner',
  name: 'Offline Verification',
  email: 'offline@tests.resq.test',
  role: 'CITIZEN' as const,
  emailVerified: false,
};
beforeEach(async () => {
  await offlineDb.outbox.clear();
  await offlineDb.settings.clear();
  await offlineDb.snapshots.clear();
  await offlineDb.settings.put({
    id: user.id,
    profile: user,
    expires: Date.now() + 86400000,
  });
});
afterAll(async () => {
  await offlineDb.delete();
});
describe('Durable offline isolation', () => {
  it('stores only one operation for repeated SOS with the same reference', async () => {
    const data = {
      requestKey: randomUUID(),
      description: 'Synthetic offline verification',
      location: 'Test fixture only',
      latitude: 1,
      longitude: 1,
    };
    await queueOperation(user.id, '/incidents', data);
    await queueOperation(user.id, '/incidents', data);
    expect(await offlineDb.outbox.count()).toBe(1);
    expect((await offlineDb.outbox.toArray())[0].state).toBe('pending');
  });
  it('rejects changing an already queued operation', async () => {
    const data = {
      requestKey: randomUUID(),
      description: 'Synthetic offline verification',
      location: 'Test fixture only',
      latitude: 1,
      longitude: 1,
    };
    await queueOperation(user.id, '/incidents', data);
    await expect(
      queueOperation(user.id, '/incidents', { ...data, latitude: 2 }),
    ).rejects.toThrow('already in use');
  });
  it('does not permit offline dispatch or resource changes', async () => {
    await expect(
      queueOperation(user.id, '/dispatch/commit', {}),
    ).rejects.toThrow('live connection');
    await expect(
      queueOperation(user.id, '/network/vehicle', {}),
    ).rejects.toThrow('live connection');
  });
  it('requires explicit opt-in and a versioned status operation', async () => {
    await expect(queueOperation('other', '/incidents', {})).rejects.toThrow(
      'Enable offline',
    );
    await expect(
      queueOperation(user.id, '/incidents/example/status', {
        status: 'ACCEPTED',
      }),
    ).rejects.toThrow();
  });
  it('isolates saved snapshots by authenticated account', async () => {
    await saveSnapshot(user, [], { hospitals: [], ambulances: [] });
    expect((await readSnapshot(user.id))?.incidents).toEqual([]);
    expect(await readSnapshot('different-user')).toBeNull();
  });
});
