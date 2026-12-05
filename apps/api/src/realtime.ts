import { attachConsultationSignaling } from './consultations.js';
import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { fromNodeHeaders } from 'better-auth/node';
import { PublicUserSchema } from '@resq/shared';
import type { Auth } from './auth.js';
import type { createDatabase } from './database.js';
import { incidentInclude, visibleTo } from './emergencies.js';
export function attachRealtime(
  server: HttpServer,
  auth: Auth,
  db: ReturnType<typeof createDatabase>,
  origin: string,
) {
  const origins = [origin];
  const local = new URL(origin);
  if (['localhost', '127.0.0.1'].includes(local.hostname)) {
    local.hostname = local.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
    origins.push(local.origin);
  }
  const io = new Server(server, {
    cors: { origin: origins, credentials: true },
    allowRequest: (req, done) => {
      // Same-origin polling GETs omit Origin; browsers still send Referer.
      // WebSocket upgrades and cross-origin requests must pass the Origin check.
      let requestOrigin = req.headers.origin;
      if (!requestOrigin && req.headers.referer) {
        try {
          requestOrigin = new URL(req.headers.referer).origin;
        } catch {
          /* Reject invalid URLs. */
        }
      }
      done(null, origins.includes(requestOrigin ?? ''));
    },
  });
  io.use(async (socket, next) => {
    try {
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(socket.handshake.headers),
      });
      if (!session) {
        next(new Error('Please sign in again.'));
        return;
      }
      socket.data.userId = session.user.id;
      next();
    } catch {
      next(new Error('Unable to verify your session.'));
    }
  });
  io.on('connection', (socket) =>
    attachConsultationSignaling(io, socket, db, auth),
  );
  return {
    io,
    publishNetwork: async () => {
      const sockets = await io.fetchSockets();
      await Promise.all(
        sockets.map(async (socket) => {
          const session = await auth.api.getSession({
            headers: fromNodeHeaders(socket.handshake.headers),
          });
          if (!session) {
            socket.disconnect(true);
            return;
          }
          if (session.user.role !== 'CITIZEN') socket.emit('network:changed');
        }),
      );
    },
    publish: async (id: string) => {
      const incident = await db.emergencyIncident.findUnique({
        where: { id },
        include: incidentInclude,
      });
      if (!incident) return;
      const sockets = await io.fetchSockets();
      await Promise.all(
        sockets.map(async (socket) => {
          // Recheck the stored session and current role before every delivery.
          // Signing out or changing roles must revoke access on an open connection too.
          const session = await auth.api.getSession({
            headers: fromNodeHeaders(socket.handshake.headers),
          });
          if (!session) {
            socket.disconnect(true);
            return;
          }
          const user = PublicUserSchema.parse(session.user);
          if (visibleTo(incident, user))
            socket.emit('incident:changed', { id });
        }),
      );
    },
  };
}
