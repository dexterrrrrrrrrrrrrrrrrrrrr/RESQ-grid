import type { ManagerOptions, SocketOptions } from 'socket.io-client';
// Vercel's proxy uses a slash-free source and an explicit Engine.IO destination.
export function realtimeConfig(
  polling: boolean,
): Partial<ManagerOptions & SocketOptions> {
  return {
    path: '/api/socket.io',
    withCredentials: true,
    ...(polling
      ? { transports: ['polling'], upgrade: false, addTrailingSlash: false }
      : {}),
  };
}
export const realtimeOptions = realtimeConfig(
  import.meta.env.VITE_REALTIME_TRANSPORT === 'polling',
);
