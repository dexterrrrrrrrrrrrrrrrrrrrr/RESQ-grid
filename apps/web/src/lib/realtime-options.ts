import type { ManagerOptions, SocketOptions } from 'socket.io-client';
// Vercel's same-origin HTTP proxy carries authenticated polling; WebRTC media stays peer-to-peer.
export const realtimeOptions: Partial<ManagerOptions & SocketOptions> = {
  path: '/api/socket.io',
  withCredentials: true,
  ...(import.meta.env.VITE_REALTIME_TRANSPORT === 'polling'
    ? { transports: ['polling'], upgrade: false }
    : {}),
};
