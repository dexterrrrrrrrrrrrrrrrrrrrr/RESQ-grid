import express from 'express';
import { createHmac } from 'node:crypto';
import { z } from 'zod';
import type { PublicUser } from '@resq/shared';
import type { Server, Socket } from 'socket.io';
import type { Auth } from './auth.js';
import type { createDatabase } from './database.js';
import { fromNodeHeaders } from 'better-auth/node';
import { PublicUserSchema } from '@resq/shared';
import {
  WorkflowError,
  incidentInclude,
  visibleTo,
  serial,
} from './emergencies.js';
type Database = ReturnType<typeof createDatabase>;
export async function consultationAccess(
  db: Database,
  id: string,
  user: PublicUser,
) {
  const call = await db.consultation.findUnique({
    where: { id },
    include: { incident: { include: incidentInclude } },
  });
  if (
    !call ||
    call.endedAt ||
    Date.now() - call.createdAt.getTime() > 1800000 ||
    !['AMBULANCE', 'HOSPITAL'].includes(user.role) ||
    !visibleTo(call.incident, user) ||
    ['COMPLETED', 'CANCELLED'].includes(call.incident.status)
  )
    throw new WorkflowError(
      403,
      'This consultation is unavailable for your assignment.',
    );
  return call;
}
export function createConsultationRouter(
  db: Database,
  publish: (id: string) => Promise<void>,
) {
  const router = express.Router();
  router.get('/rtc/config', (_req, res) => {
    if (!['AMBULANCE', 'HOSPITAL'].includes(res.locals.user.role))
      throw new WorkflowError(
        403,
        'Consultation configuration is available to response teams only.',
      );
    const iceServers: {
      urls: string | string[];
      username?: string;
      credential?: string;
    }[] = [{ urls: 'stun:stun.l.google.com:19302' }];
    const secret = process.env.TURN_SECRET;
    const url = process.env.TURN_URL;
    if (secret && url) {
      const username = `${Math.floor(Date.now() / 1000) + 3600}:${res.locals.user.id}`;
      iceServers.push({
        urls: url.split(','),
        username,
        credential: createHmac('sha1', secret)
          .update(username)
          .digest('base64'),
      });
    }
    res.json({ iceServers, relayConfigured: !!(secret && url) });
  });
  router.post('/incidents/:id/call', async (req, res) => {
    const user: PublicUser = res.locals.user;
    const row = await serial(db, async (tx) => {
      const incident = await tx.emergencyIncident.findUnique({
        where: { id: req.params.id },
        include: incidentInclude,
      });
      if (
        !incident ||
        !['AMBULANCE', 'HOSPITAL'].includes(user.role) ||
        !visibleTo(incident, user) ||
        ['REQUESTED', 'COMPLETED', 'CANCELLED'].includes(incident.status)
      )
        throw new WorkflowError(
          403,
          'Consultation is available to the assigned crew and receiving hospital only.',
        );
      await tx.consultation.updateMany({
        where: {
          incidentId: incident.id,
          endedAt: null,
          createdAt: { lt: new Date(Date.now() - 1800000) },
        },
        data: { status: 'ENDED', endedAt: new Date() },
      });
      const existing = await tx.consultation.findFirst({
        where: { incidentId: incident.id, endedAt: null },
      });
      if (existing) return existing;
      const call = await tx.consultation.create({
        data: { incidentId: incident.id, createdBy: user.id },
      });
      await tx.auditEvent.create({
        data: {
          incidentId: incident.id,
          actorId: user.id,
          action: 'Consultation opened',
        },
      });
      return call;
    });
    res.json({ id: row.id, status: row.status });
    void publish(row.incidentId).catch(() => {});
  });
  return router;
}
const SignalSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('offer'),
    payload: z.object({ type: z.literal('offer'), sdp: z.string().max(50000) }),
    callId: z.string().uuid(),
  }),
  z.object({
    type: z.literal('answer'),
    payload: z.object({
      type: z.literal('answer'),
      sdp: z.string().max(50000),
    }),
    callId: z.string().uuid(),
  }),
  z.object({
    type: z.literal('candidate'),
    payload: z.object({
      candidate: z.string().max(5000),
      sdpMid: z.string().nullable().optional(),
      sdpMLineIndex: z.number().int().nullable().optional(),
      usernameFragment: z.string().nullable().optional(),
    }),
    callId: z.string().uuid(),
  }),
]);
const joinLocks = new WeakMap<Server, Set<string>>();
export function attachConsultationSignaling(
  io: Server,
  socket: Socket,
  db: Database,
  auth: Auth,
) {
  if (!joinLocks.has(io)) joinLocks.set(io, new Set());
  const current = async () => {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(socket.handshake.headers),
    });
    if (!session) throw new WorkflowError(401, 'Session expired.');
    return PublicUserSchema.parse(session.user);
  };
  let count = 0;
  let windowAt = Date.now();
  type Ack = (value: {
    ok: boolean;
    message?: string;
    initiator?: boolean;
  }) => void;
  socket.on('rtc:join', async (input: unknown, ack: Ack = () => {}) => {
    let held: string | undefined;
    const locks = joinLocks.get(io)!;
    try {
      const id = z.object({ callId: z.string().uuid() }).parse(input).callId;
      const user = await current();
      await consultationAccess(db, id, user);
      const lock = `${id}:${user.role}`;
      if (locks.has(lock))
        throw new WorkflowError(
          409,
          'Another participant is joining for your role.',
        );
      locks.add(lock);
      held = lock;
      const room = `consultation:${id}`;
      const peers = await io.in(room).fetchSockets();
      if (peers.some((p) => p.id !== socket.id && p.data.rtcRole === user.role))
        throw new WorkflowError(
          409,
          'Your role already has a participant in this call.',
        );
      for (const old of socket.rooms)
        if (old.startsWith('consultation:') && old !== room)
          await socket.leave(old);
      socket.data.callId = id;
      socket.data.rtcRole = user.role;
      await socket.join(room);
      const size = (await io.in(room).fetchSockets()).length;
      if (size === 2)
        await db.consultation.updateMany({
          where: { id, endedAt: null },
          data: { status: 'ACTIVE' },
        });
      ack({ ok: true, initiator: user.role === 'AMBULANCE' });
      io.to(room).emit('rtc:peers', { count: size });
    } catch (e) {
      ack({
        ok: false,
        message:
          e instanceof WorkflowError ? e.message : 'Cannot join consultation.',
      });
    } finally {
      if (held) locks.delete(held);
    }
  });
  socket.on('rtc:signal', async (input: unknown, ack: Ack = () => {}) => {
    try {
      if (Date.now() - windowAt > 1000) {
        windowAt = Date.now();
        count = 0;
      }
      if (++count > 50)
        throw new WorkflowError(429, 'Signaling rate exceeded.');
      const data = SignalSchema.parse(input);
      if (
        socket.data.callId !== data.callId ||
        !socket.rooms.has(`consultation:${data.callId}`)
      )
        throw new WorkflowError(403, 'Join the consultation first.');
      const user = await current();
      await consultationAccess(db, data.callId, user);
      const peers = await io.in(`consultation:${data.callId}`).fetchSockets();
      for (const peer of peers) {
        if (peer.id === socket.id) continue;
        const session = await auth.api.getSession({
          headers: fromNodeHeaders(peer.handshake.headers),
        });
        if (!session) {
          peer.disconnect(true);
          continue;
        }
        try {
          await consultationAccess(
            db,
            data.callId,
            PublicUserSchema.parse(session.user),
          );
          peer.emit('rtc:signal', { type: data.type, payload: data.payload });
        } catch {
          peer.disconnect(true);
        }
      }
      ack({ ok: true });
    } catch (e) {
      ack({
        ok: false,
        message: e instanceof WorkflowError ? e.message : 'Invalid signal.',
      });
    }
  });
  socket.on('rtc:end', async (_input: unknown, ack: Ack = () => {}) => {
    try {
      const user = await current();
      const id = socket.data.callId;
      if (typeof id !== 'string')
        throw new WorkflowError(403, 'No active consultation.');
      const call = await consultationAccess(db, id, user);
      await db.consultation.updateMany({
        where: { id, endedAt: null },
        data: { status: 'ENDED', endedAt: new Date() },
      });
      await db.auditEvent.create({
        data: {
          incidentId: call.incidentId,
          actorId: user.id,
          action: 'Consultation ended',
        },
      });
      io.to(`consultation:${id}`).emit('rtc:ended');
      io.in(`consultation:${id}`).socketsLeave(`consultation:${id}`);
      socket.data.callId = undefined;
      ack({ ok: true });
    } catch {
      ack({ ok: false, message: 'Unable to end consultation.' });
    }
  });
  socket.on('disconnecting', () => {
    for (const room of socket.rooms)
      if (room.startsWith('consultation:'))
        socket.to(room).emit('rtc:peers', { count: 1 });
  });
}
