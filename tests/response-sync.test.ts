// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { useCare } from '../apps/web/src/lib/care';
import { NetworkError } from '../apps/web/src/lib/api';
import type { PublicUser } from '@resq/shared';
const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  save: vi.fn(),
  read: vi.fn(),
  setUser: vi.fn(),
  disconnect: vi.fn(),
  handlers: new Map<string, (data?: unknown) => void>(),
  user: null as PublicUser | null,
}));
vi.mock('../apps/web/src/lib/session', () => ({
  useSession: () => ({ user: mocks.user, setUser: mocks.setUser }),
}));
vi.mock('../apps/web/src/lib/api', async (original) => ({
  ...(await original<object>()),
  api: mocks.api,
}));
vi.mock('../apps/web/src/lib/offline', () => ({
  saveSnapshot: mocks.save,
  readSnapshot: mocks.read,
}));
vi.mock('socket.io-client', () => ({
  io: () => ({
    on: (event: string, fn: (data?: unknown) => void) =>
      mocks.handlers.set(event, fn),
    disconnect: mocks.disconnect,
  }),
}));
let latest: ReturnType<typeof useCare>;
let root: ReturnType<typeof createRoot>;
let container: HTMLDivElement;
const network = { hospitals: [], ambulances: [] };
const incident = {
  id: 'fixture',
  description: 'Synthetic request',
  location: 'QA',
  latitude: 1,
  longitude: 1,
  status: 'REQUESTED',
  createdAt: new Date().toISOString(),
  citizenName: 'QA',
  ambulance: null,
  hospital: null,
  history: [],
};
function Probe() {
  latest = useCare();
  return h('p', null, latest.error);
}
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  mocks.user = {
    id: 'first',
    name: 'QA',
    email: 'qa@example.test',
    emailVerified: true,
    isAnonymous: false,
    role: 'COMMAND',
  };
  mocks.api.mockImplementation(async (path: string) =>
    path === '/incidents' ? [incident] : network,
  );
  mocks.save.mockResolvedValue(undefined);
  mocks.read.mockResolvedValue(null);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  mocks.handlers.clear();
});
async function mount() {
  await act(async () => root.render(h(Probe)));
}
it('keeps an in-flight read alive during event bursts and performs one follow-up', async () => {
  let release!: (v: unknown) => void;
  const pending = new Promise((r) => {
    release = r;
  });
  mocks.api.mockImplementation((path: string) =>
    path === '/incidents' ? pending : Promise.resolve(network),
  );
  await mount();
  const signal = mocks.api.mock.calls[0][1].signal as AbortSignal;
  await act(async () => {
    for (let i = 0; i < 5; i++)
      mocks.handlers.get('incident:changed')!({ id: 'fixture' });
  });
  expect(signal.aborted).toBe(false);
  expect(mocks.api).toHaveBeenCalledTimes(2);
  mocks.api.mockImplementation(async (path: string) =>
    path === '/incidents' ? [incident] : network,
  );
  await act(async () => {
    release([incident]);
  });
  expect(mocks.api).toHaveBeenCalledTimes(4);
  expect(latest.incidents[0].id).toBe('fixture');
  expect(latest.refreshing).toBe(false);
});
it('preserves a validated snapshot when only the network half of a refresh is malformed', async () => {
  await mount();
  const at = latest.lastSyncedAt;
  mocks.api.mockImplementation(async (path: string) =>
    path === '/incidents'
      ? [{ ...incident, id: 'new' }]
      : { hospitals: 'broken' },
  );
  await act(async () => {
    await latest.refresh();
  });
  expect(latest.incidents[0].id).toBe('fixture');
  expect(latest.lastSyncedAt).toBe(at);
  expect(latest.error).toContain('Latest sync failed');
  expect(latest.live).toBe(false);
});
it('does not call fresh server data stale merely because offline storage failed', async () => {
  mocks.save.mockRejectedValue(new Error('Device storage full'));
  await mount();
  await act(async () => {
    mocks.handlers.get('connect')!();
  });
  expect(latest.error).toBe('');
  expect(latest.live).toBe(true);
  expect(latest.storageWarning).toContain('could not save an offline copy');
  expect(latest.incidents).toHaveLength(1);
});
it('keeps newer in-memory data during an outage and recovers on an online event', async () => {
  await mount();
  const at = latest.lastSyncedAt!;
  mocks.api.mockRejectedValue(new NetworkError('Unavailable'));
  mocks.read.mockResolvedValue({
    incidents: [{ ...incident, id: 'old' }],
    network,
    savedAt: at - 60000,
  });
  await act(async () => {
    await latest.refresh();
  });
  expect(latest.incidents[0].id).toBe('fixture');
  expect(latest.lastSyncedAt).toBe(at);
  expect(latest.error).not.toBe('');
  mocks.api.mockImplementation(async (path: string) =>
    path === '/incidents' ? [{ ...incident, id: 'recovered' }] : network,
  );
  await act(async () => {
    window.dispatchEvent(new Event('online'));
  });
  expect(latest.incidents[0].id).toBe('recovered');
  expect(latest.error).toBe('');
});
it('refreshes after focus returns and hides one account snapshot from another account', async () => {
  await mount();
  const before = mocks.api.mock.calls.length;
  await act(async () => {
    window.dispatchEvent(new Event('focus'));
  });
  expect(mocks.api.mock.calls.length).toBeGreaterThan(before);
  mocks.user = { ...mocks.user!, id: 'second' };
  mocks.api.mockRejectedValue(new NetworkError('Unavailable'));
  await act(async () => root.render(h(Probe)));
  expect(latest.incidents).toEqual([]);
  expect(latest.lastSyncedAt).toBe(null);
});
it('aborts pending requests and removes recovery listeners on unmount', async () => {
  mocks.api.mockImplementation(() => new Promise(() => {}));
  await mount();
  const signal = mocks.api.mock.calls[0][1].signal as AbortSignal;
  await act(() => root.unmount());
  expect(signal.aborted).toBe(true);
  expect(mocks.disconnect).toHaveBeenCalledOnce();
  const count = mocks.api.mock.calls.length;
  window.dispatchEvent(new Event('online'));
  window.dispatchEvent(new Event('focus'));
  expect(mocks.api.mock.calls.length).toBe(count);
});

it('keeps the active workspace mounted when the same session is refreshed', async () => {
  await mount();
  const count = mocks.api.mock.calls.length;
  mocks.user = { ...mocks.user! };
  mocks.api.mockImplementation(() => new Promise(() => {}));
  await act(async () => root.render(h(Probe)));
  expect(latest.loading).toBe(false);
  expect(latest.incidents[0].id).toBe('fixture');
  expect(mocks.api.mock.calls.length).toBe(count);
  expect(mocks.disconnect).not.toHaveBeenCalled();
});
