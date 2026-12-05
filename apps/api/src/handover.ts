import express from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { HandoverCodeSchema, type PublicUser } from '@resq/shared';
import type { createDatabase } from './database.js';
import {
  WorkflowError,
  serial,
  record,
  incidentInclude,
  visibleTo,
} from './emergencies.js';
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
export function createHandoverRouter(
  db: ReturnType<typeof createDatabase>,
  publish: (id: string) => Promise<void>,
) {
  const router = express.Router();
  router.post('/incidents/:id/handover-token', async (req, res) => {
    const user = res.locals.user as PublicUser;
    if (user.role !== 'AMBULANCE')
      throw new WorkflowError(
        403,
        'Only the assigned crew can issue a handover code.',
      );
    const code = randomBytes(24).toString('base64url');
    const expiresAt = new Date(Date.now() + 300000);
    await serial(db, async (tx) => {
      const i = await tx.emergencyIncident.findUnique({
        where: { id: req.params.id },
        include: incidentInclude,
      });
      if (!i || !visibleTo(i, user))
        throw new WorkflowError(404, 'Assigned journey not found.');
      if (
        !['TO_HOSPITAL', 'ARRIVED'].includes(i.status) ||
        i.reservation?.status !== 'CONFIRMED'
      )
        throw new WorkflowError(
          409,
          'Confirm the receiving hospital and start transport before issuing a handover.',
        );
      if (
        await tx.handoverToken.findFirst({
          where: { incidentId: i.id, usedAt: { not: null } },
        })
      )
        throw new WorkflowError(
          409,
          'This journey already has an acknowledged handover.',
        );
      await tx.handoverToken.updateMany({
        where: { incidentId: i.id, usedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.handoverToken.create({
        data: {
          incidentId: i.id,
          tokenHash: hash(code),
          createdBy: user.id,
          expiresAt,
        },
      });
    });
    res.status(201).json({ code: `RESQ-HANDOVER:${code}`, expiresAt });
  });
  router.post('/hospital/handover/receive', async (req, res) => {
    const user = res.locals.user as PublicUser;
    if (user.role !== 'HOSPITAL')
      throw new WorkflowError(
        403,
        'Only the receiving hospital can acknowledge handover.',
      );
    const input = HandoverCodeSchema.safeParse(req.body);
    if (!input.success)
      throw new WorkflowError(400, 'Scan or paste a valid handover code.');
    const incidentId = await serial(db, async (tx) => {
      const token = await tx.handoverToken.findUnique({
        where: {
          tokenHash: hash(input.data.code.replace(/^RESQ-HANDOVER:/, '')),
        },
        include: { incident: { include: incidentInclude } },
      });
      if (!token || !visibleTo(token.incident, user))
        throw new WorkflowError(
          404,
          'Handover code not found for this hospital.',
        );
      if (
        token.usedAt ||
        token.revokedAt ||
        token.expiresAt.getTime() <= Date.now()
      )
        throw new WorkflowError(
          409,
          'This handover code is expired, replaced or already used. Ask the crew for a new code.',
        );
      const i = token.incident;
      if (i.status !== 'ARRIVED' || i.reservation?.status !== 'CONFIRMED')
        throw new WorkflowError(
          409,
          'The crew must mark arrival before handover can be acknowledged.',
        );
      const prior = await tx.handoverToken.findFirst({
        where: { incidentId: i.id, usedAt: { not: null } },
      });
      if (prior)
        throw new WorkflowError(
          409,
          'This journey already has an acknowledged handover.',
        );
      await tx.handoverToken.update({
        where: { id: token.id },
        data: { usedAt: new Date(), usedBy: user.id },
      });
      await record(
        tx,
        i.id,
        user.id,
        i.status,
        'Receiving hospital acknowledged secure QR handover',
      );
      return i.id;
    });
    res.json({ incidentId, acknowledged: true });
    void publish(incidentId).catch(() => {});
  });
  return router;
}
