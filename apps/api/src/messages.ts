import express from 'express';
import { z } from 'zod';
import {
  SendMessageSchema,
  IncidentMessageSchema,
  type PublicUser,
} from '@resq/shared';
import type { createDatabase } from './database.js';
import type { IncidentMessage } from './generated/prisma/client.js';
import {
  WorkflowError,
  incidentInclude,
  visibleTo,
  serial,
} from './emergencies.js';
const publicMessage = (message: IncidentMessage) =>
  IncidentMessageSchema.parse({
    ...message,
    createdAt: message.createdAt.toISOString(),
  });
export function createMessagesRouter(
  db: ReturnType<typeof createDatabase>,
  publish: (id: string) => Promise<void>,
) {
  const router = express.Router();
  router.get('/incidents/:id/messages', async (req, res) => {
    const incident = await db.emergencyIncident.findUnique({
      where: { id: req.params.id },
      include: incidentInclude,
    });
    if (!incident || !visibleTo(incident, res.locals.user))
      throw new WorkflowError(404, 'Request not found.');
    const query = z
      .object({ before: z.string().uuid().optional() })
      .safeParse(req.query);
    if (!query.success) throw new WorkflowError(400, 'Invalid message page.');
    const { before } = query.data;
    if (
      before &&
      !(await db.incidentMessage.findFirst({
        where: { id: before, incidentId: incident.id },
      }))
    )
      throw new WorkflowError(400, 'Invalid message page.');
    const rows = await db.incidentMessage.findMany({
      where: { incidentId: incident.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 51,
      ...(before ? { cursor: { id: before }, skip: 1 } : {}),
    });
    const page = rows.slice(0, 50);
    res.json({
      messages: page.reverse().map(publicMessage),
      nextBefore: rows.length > 50 ? rows[49].id : null,
    });
  });
  router.post('/incidents/:id/messages', async (req, res) => {
    const user: PublicUser = res.locals.user;
    const parsed = SendMessageSchema.safeParse(req.body);
    if (!parsed.success)
      throw new WorkflowError(
        400,
        'Messages need a unique reference and 1 to 1000 characters of text.',
      );
    const input = parsed.data;
    const message = await serial(db, async (tx) => {
      const incident = await tx.emergencyIncident.findUnique({
        where: { id: req.params.id },
        include: incidentInclude,
      });
      if (!incident || !visibleTo(incident, user))
        throw new WorkflowError(404, 'Request not found.');
      const existing = await tx.incidentMessage.findUnique({
        where: {
          incidentId_senderId_clientKey: {
            incidentId: incident.id,
            senderId: user.id,
            clientKey: input.clientKey,
          },
        },
      });
      if (existing) {
        if (existing.body !== input.body)
          throw new WorkflowError(
            409,
            'This message reference was already used for different text.',
          );
        return existing;
      }
      if (['COMPLETED', 'CANCELLED'].includes(incident.status))
        throw new WorkflowError(
          409,
          'This response is closed. Its messages are read-only.',
        );
      const recent = await tx.incidentMessage.count({
        where: {
          senderId: user.id,
          incidentId: incident.id,
          createdAt: { gte: new Date(Date.now() - 60000) },
        },
      });
      if (recent >= 20)
        throw new WorkflowError(
          429,
          'Message limit reached. Wait a minute before sending more.',
        );
      return tx.incidentMessage.create({
        data: {
          ...input,
          incidentId: incident.id,
          senderId: user.id,
          senderName: user.name,
          senderRole: user.role,
        },
      });
    });
    res.status(201).json(publicMessage(message));
    void publish(req.params.id).catch(() => {});
  });
  return router;
}
