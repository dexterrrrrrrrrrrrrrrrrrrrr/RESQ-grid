// @vitest-environment jsdom
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { ConsultationPanel } from '../apps/web/src/components/ConsultationPanel';
const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => void>(),
  api: vi.fn(),
}));
vi.mock('../apps/web/src/lib/api', () => ({ api: mocks.api }));
vi.mock('socket.io-client', () => ({
  io: () => {
    const socket = {
      on: (name: string, handler: (...args: unknown[]) => void) => {
        mocks.handlers.set(name, handler);
      },
      timeout: () => socket,
      emit: (
        _name: string,
        _body: unknown,
        ack: (error: null, value: unknown) => void,
      ) => ack(null, { ok: true, initiator: true }),
      disconnect: vi.fn(),
    };
    return socket;
  },
}));
it('offers an explicit playback action after autoplay is blocked, clears it after playback, and releases media on exit', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const track = { stop: vi.fn(), kind: 'audio', enabled: true };
  const media = { getTracks: () => [track] };
  const peers: Peer[] = [];
  class Peer {
    ontrack?: (event: { streams: unknown[] }) => void;
    close = vi.fn();
    addTrack = vi.fn();
    constructor() {
      peers.push(this);
    }
  }
  vi.stubGlobal('RTCPeerConnection', Peer);
  vi.stubGlobal('isSecureContext', true);
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: vi.fn(async () => media) },
  });
  mocks.api.mockImplementation(async (path: string) =>
    path === '/rtc/config'
      ? { iceServers: [], relayConfigured: false }
      : { id: 'qa-call' },
  );
  const play = vi
    .spyOn(HTMLMediaElement.prototype, 'play')
    .mockRejectedValueOnce(new DOMException('Blocked', 'NotAllowedError'))
    .mockResolvedValue(undefined);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () =>
      root.render(h(ConsultationPanel, { incidentId: 'qa-incident' })),
    );
    await act(async () =>
      Array.from(host.querySelectorAll('button'))
        .find((b) => b.textContent === 'Join consultation')!
        .click(),
    );
    const partner = host.querySelector(
      'video[aria-label="Response partner live video"]',
    );
    expect(partner?.hasAttribute('controls')).toBe(false);
    await act(async () => mocks.handlers.get('connect')!());
    await act(async () => peers[0].ontrack!({ streams: [media] }));
    const resume = Array.from(host.querySelectorAll('button')).find(
      (b) => b.textContent === 'Play response audio and video',
    );
    expect(resume).toBeDefined();
    expect(host.textContent).toContain(
      'browser paused incoming sound and picture',
    );
    await act(async () => resume!.click());
    expect(play).toHaveBeenCalledTimes(2);
    expect(host.textContent).not.toContain(
      'browser paused incoming sound and picture',
    );
    await act(async () => root.unmount());
    expect(track.stop).toHaveBeenCalled();
    expect(peers[0].close).toHaveBeenCalled();
  } finally {
    if (host.hasChildNodes()) await act(async () => root.unmount());
    host.remove();
    play.mockRestore();
    vi.unstubAllGlobals();
  }
});
