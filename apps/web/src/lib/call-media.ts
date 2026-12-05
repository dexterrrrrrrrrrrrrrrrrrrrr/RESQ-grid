export interface MediaCounter {
  id: string;
  type: string;
  kind?: string;
  mediaType?: string;
  bytesReceived?: number;
}
export function receivedMedia(
  samples: MediaCounter[],
  previous: ReadonlyMap<string, number>,
) {
  const next = new Map<string, number>();
  let audio = false,
    video = false;
  for (const stat of samples) {
    if (
      stat.type !== 'inbound-rtp' ||
      typeof stat.bytesReceived !== 'number' ||
      !Number.isFinite(stat.bytesReceived) ||
      stat.bytesReceived < 0
    )
      continue;
    const bytes = stat.bytesReceived;
    next.set(stat.id, bytes);
    const arriving = bytes > (previous.get(stat.id) ?? 0);
    if ((stat.kind ?? stat.mediaType) === 'audio') audio ||= arriving;
    if ((stat.kind ?? stat.mediaType) === 'video') video ||= arriving;
  }
  return { audio, video, next };
}
