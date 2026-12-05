import { describe, expect, it } from 'vitest';
import { receivedMedia } from '../apps/web/src/lib/call-media';
describe('incoming consultation media activity', () => {
  it('requires received bytes and distinguishes audio from video', () => {
    const result = receivedMedia(
      [
        { id: 'audio', type: 'inbound-rtp', kind: 'audio', bytesReceived: 40 },
        { id: 'video', type: 'inbound-rtp', kind: 'video', bytesReceived: 0 },
      ],
      new Map(),
    );
    expect(result.audio).toBe(true);
    expect(result.video).toBe(false);
  });
  it('marks stalled and reset counters as waiting, then detects resumed data', () => {
    const sample = (bytesReceived: number) => [
      { id: 'v', type: 'inbound-rtp', kind: 'video', bytesReceived },
    ];
    const stalled = receivedMedia(sample(100), new Map([['v', 100]]));
    expect(stalled.video).toBe(false);
    const reset = receivedMedia(sample(0), stalled.next);
    expect(reset.video).toBe(false);
    expect(receivedMedia(sample(1), reset.next).video).toBe(true);
  });
  it('ignores outgoing, remote reports and invalid counters', () => {
    const result = receivedMedia(
      [
        { id: 'a', type: 'outbound-rtp', kind: 'audio', bytesReceived: 100 },
        {
          id: 'b',
          type: 'remote-inbound-rtp',
          kind: 'video',
          bytesReceived: 100,
        },
        { id: 'c', type: 'inbound-rtp', kind: 'video', bytesReceived: NaN },
        { id: 'd', type: 'inbound-rtp', kind: 'audio', bytesReceived: -1 },
        { id: 'e', type: 'inbound-rtp', kind: 'video' },
      ],
      new Map(),
    );
    expect(result).toEqual({ audio: false, video: false, next: new Map() });
  });
  it('accepts mediaType reports and drops departed tracks from the next snapshot', () => {
    const result = receivedMedia(
      [
        {
          id: 'new',
          type: 'inbound-rtp',
          mediaType: 'audio',
          bytesReceived: 1,
        },
      ],
      new Map([['departed', 90]]),
    );
    expect(result.audio).toBe(true);
    expect([...result.next.keys()]).toEqual(['new']);
  });
});
