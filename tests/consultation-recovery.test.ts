// @vitest-environment jsdom
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ConsultationPanel } from '../apps/web/src/components/ConsultationPanel';
const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  handlers: new Map<string, (...args: unknown[]) => void>(),
  disconnect: vi.fn(),
}));
vi.mock('../apps/web/src/lib/api', () => ({ api: mocks.api }));
vi.mock('socket.io-client', () => ({
  io: () => {
    const socket = {
      connected: true,
      on: (name: string, handler: (...args: unknown[]) => void) =>
        mocks.handlers.set(name, handler),
      timeout: () => socket,
      emit: (
        _name: string,
        _body: unknown,
        ack: (error: null, value: unknown) => void,
      ) => ack(null, { ok: true, initiator: true }),
      disconnect: mocks.disconnect,
    };
    return socket;
  },
}));
let root: ReturnType<typeof createRoot>, host: HTMLDivElement;
let getMedia: ReturnType<typeof vi.fn>;
let tracks: {
  kind: string;
  enabled: boolean;
  stop: ReturnType<typeof vi.fn>;
}[];
let peers: Peer[];
class Peer {
  connectionState = 'new';
  onconnectionstatechange?: () => void;
  close = vi.fn();
  addTrack = vi.fn();
  getStats = vi.fn(async () => new Map());
  getSenders = () => [];
  constructor() {
    peers.push(this);
  }
}
const stream = () => ({
  getTracks: () => tracks,
  getVideoTracks: () => tracks.filter((t) => t.kind === 'video'),
});
const button = (text: string) =>
  Array.from(host.querySelectorAll('button')).find(
    (b) => b.textContent === text,
  )!;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal('RTCPeerConnection', Peer);
  tracks = [
    { kind: 'audio', enabled: true, stop: vi.fn() },
    { kind: 'video', enabled: true, stop: vi.fn() },
  ];
  peers = [];
  getMedia = vi.fn(async () => stream());
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: getMedia },
  });
  mocks.api.mockImplementation(async (path: string) =>
    path === '/rtc/config'
      ? { iceServers: [], relayConfigured: false }
      : { id: 'qa-call' },
  );
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  mocks.handlers.clear();
});
async function join() {
  await act(async () =>
    root.render(h(ConsultationPanel, { incidentId: 'qa-incident' })),
  );
  await act(async () => button('Join consultation').click());
}
async function connected() {
  await act(async () => mocks.handlers.get('connect')!());
}
it('stops capture when signaling never connects and allows a fresh attempt', async () => {
  await join();
  await act(async () => vi.advanceTimersByTimeAsync(20000));
  expect(host.textContent).toContain('did not connect in time');
  for (const track of tracks) expect(track.stop).toHaveBeenCalled();
  expect(peers[0].close).toHaveBeenCalled();
  expect(button('Join consultation').disabled).toBe(false);
});
it('stops capture after a signaling outage even if media was connected', async () => {
  await join();
  await connected();
  peers[0].connectionState = 'connected';
  await act(() => peers[0].onconnectionstatechange!());
  await act(() => mocks.handlers.get('disconnect')!());
  await act(async () => vi.advanceTimersByTimeAsync(29999));
  expect(tracks[0].stop).not.toHaveBeenCalled();
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(host.textContent).toContain('did not recover within 30 seconds');
  for (const track of tracks) expect(track.stop).toHaveBeenCalled();
});
it('cancels the signaling deadline only after successful authorized rejoin', async () => {
  await join();
  await connected();
  await act(() => mocks.handlers.get('disconnect')!());
  await act(async () => vi.advanceTimersByTimeAsync(15000));
  await connected();
  await act(async () => vi.advanceTimersByTimeAsync(20000));
  expect(tracks[0].stop).not.toHaveBeenCalled();
  expect(button('Leave call')).toBeDefined();
});
it('recovers from a brief media interruption and stops capture for a prolonged one', async () => {
  await join();
  await connected();
  peers[0].connectionState = 'disconnected';
  await act(() => peers[0].onconnectionstatechange!());
  await act(async () => vi.advanceTimersByTimeAsync(15000));
  peers[0].connectionState = 'connected';
  await act(() => peers[0].onconnectionstatechange!());
  await act(async () => vi.advanceTimersByTimeAsync(20000));
  expect(tracks[0].stop).not.toHaveBeenCalled();
  peers[0].connectionState = 'disconnected';
  await act(() => peers[0].onconnectionstatechange!());
  await act(async () => vi.advanceTimersByTimeAsync(30000));
  expect(host.textContent).toContain('media connection did not recover');
  expect(tracks[0].stop).toHaveBeenCalled();
});
it.each(['NotFoundError', 'NotReadableError', 'OverconstrainedError'])(
  'falls back to microphone only after %s',
  async (name) => {
    getMedia
      .mockRejectedValueOnce(new DOMException('Camera unavailable', name))
      .mockImplementationOnce(async () => {
        tracks = tracks.filter((t) => t.kind === 'audio');
        return stream();
      });
    await join();
    await connected();
    expect(getMedia).toHaveBeenCalledTimes(2);
    expect(getMedia.mock.calls[1][0]).toMatchObject({ video: false });
    expect(host.textContent).toContain('Camera unavailable');
    expect(host.textContent).not.toContain('Pause camera');
    expect(
      host.querySelector<HTMLInputElement>('input[type=checkbox]'),
    ).toBeNull();
  },
);
it('does not retry denied media permission automatically', async () => {
  getMedia.mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'));
  await join();
  expect(getMedia).toHaveBeenCalledTimes(1);
  expect(host.textContent).toContain('permission was denied');
  expect(peers).toHaveLength(0);
});
it('releases a late permission result after the user cancels without creating a call', async () => {
  let resolve!: (s: unknown) => void;
  getMedia.mockImplementationOnce(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  await join();
  await act(() => button('Cancel connection').click());
  await act(async () => resolve(stream()));
  for (const track of tracks) expect(track.stop).toHaveBeenCalled();
  expect(peers).toHaveLength(0);
  expect(mocks.api).toHaveBeenCalledTimes(1);
});
