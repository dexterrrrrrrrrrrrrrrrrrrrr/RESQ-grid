import express from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import {
  SharedTrackingSchema,
  TrackingLinkInputSchema,
  TrackingLinkSchema,
  type PublicUser,
} from '@resq/shared';
import type { createDatabase } from './database.js';
import { WorkflowError } from './emergencies.js';
const hash = (token: string) =>
  createHash('sha256').update(token).digest('hex');
const metadata = {
  shareLocation: true,
  id: true,
  createdAt: true,
  expiresAt: true,
  revokedAt: true,
} as const;
const serialize = (row: {
  id: string;
  shareLocation: boolean;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
}) =>
  TrackingLinkSchema.parse({
    ...row,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    revokedAt: row.revokedAt?.toISOString() ?? null,
  });
export function createTrackingRouter(db: ReturnType<typeof createDatabase>) {
  const router = express.Router();
  async function own(id: string, user: PublicUser) {
    if (
      user.role !== 'CITIZEN' ||
      !(await db.emergencyIncident.findFirst({
        where: { id, patient: { userId: user.id } },
        select: { id: true },
      }))
    )
      throw new WorkflowError(404, 'Request not found.');
  }
  router.get('/incidents/:id/tracking-links', async (req, res) => {
    await own(req.params.id, res.locals.user);
    const rows = await db.trackingLink.findMany({
      where: {
        incidentId: req.params.id,
        expiresAt: { gt: new Date() },
        revokedAt: null,
      },
      select: metadata,
      orderBy: { createdAt: 'desc' },
    });
    res.json(rows.map(serialize));
  });
  router.post('/incidents/:id/tracking-links', async (req, res) => {
    const user: PublicUser = res.locals.user;
    await own(req.params.id, user);
    const input = TrackingLinkInputSchema.safeParse(req.body);
    if (!input.success)
      throw new WorkflowError(
        400,
        'Choose a link lifetime of 1, 6 or 24 hours.',
      );
    const token = randomBytes(32).toString('base64url');
    const row = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "EmergencyIncident" WHERE "id" = ${req.params.id} FOR UPDATE`;
      const incident = await tx.emergencyIncident.findFirst({
        where: { id: req.params.id, patient: { userId: user.id } },
        select: { id: true, status: true },
      });
      if (!incident) throw new WorkflowError(404, 'Request not found.');
      if (['COMPLETED', 'CANCELLED'].includes(incident.status))
        throw new WorkflowError(
          409,
          'New tracking links are only available for active requests.',
        );
      if (
        (await tx.trackingLink.count({
          where: {
            incidentId: incident.id,
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
        })) >= 3
      )
        throw new WorkflowError(
          409,
          'Three links are already active. Revoke one before creating another.',
        );
      return tx.trackingLink.create({
        data: {
          incidentId: incident.id,
          shareLocation: input.data.shareLocation,
          tokenHash: hash(token),
          expiresAt: new Date(Date.now() + input.data.hours * 3600000),
        },
        select: metadata,
      });
    });
    res.status(201).json({ ...serialize(row), token });
  });
  router.post(
    '/incidents/:id/tracking-links/:linkId/revoke',
    async (req, res) => {
      await own(req.params.id, res.locals.user);
      const result = await db.trackingLink.updateMany({
        where: {
          id: req.params.linkId,
          incidentId: req.params.id,
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
      if (
        !result.count &&
        !(await db.trackingLink.findFirst({
          where: { id: req.params.linkId, incidentId: req.params.id },
          select: { id: true },
        }))
      )
        throw new WorkflowError(404, 'Tracking link not found.');
      res.json({ revoked: true });
    },
  );
  const limits = new Map<string, { at: number; count: number }>();
  // Public read-only endpoint. Bearer token stays in the request body, never a URL/query log.
  router.post('/tracking/view', async (req, res) => {
    const ip = req.socket.remoteAddress ?? 'local';
    const now = Date.now();
    let bucket = limits.get(ip);
    if (!bucket || bucket.at < now - 60000) {
      if (limits.size >= 1000 && !limits.has(ip)) {
        const oldest = limits.keys().next().value;
        if (oldest !== undefined) limits.delete(oldest);
      }
      bucket = { at: now, count: 0 };
      limits.set(ip, bucket);
    }
    if (++bucket.count > 90)
      throw new WorkflowError(
        429,
        'Please wait before checking tracking again.',
      );
    if (limits.size > 1000)
      for (const [key, value] of limits)
        if (value.at < now - 60000) limits.delete(key);
    const input = z
      .object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) })
      .safeParse(req.body);
    if (!input.success)
      throw new WorkflowError(
        404,
        'Tracking link is unavailable, expired or revoked.',
      );
    const link = await db.trackingLink.findFirst({
      where: {
        tokenHash: hash(input.data.token),
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: {
        expiresAt: true,
        shareLocation: true,
        incident: {
          select: {
            status: true,
            updatedAt: true,
            latitude: true,
            longitude: true,
            assignment: {
              select: {
                releasedAt: true,
                ambulance: {
                  select: {
                    latitude: true,
                    longitude: true,
                    locationAt: true,
                    sharing: true,
                    accuracy: true,
                  },
                },
              },
            },
            reservation: {
              select: {
                resource: { select: { hospital: { select: { name: true } } } },
              },
            },
            history: {
              select: { status: true, createdAt: true },
              orderBy: { createdAt: 'asc' },
            },
          },
        },
      },
    });
    if (!link)
      throw new WorkflowError(
        404,
        'Tracking link is unavailable, expired or revoked.',
      );
    const incident = link.incident;
    const crew = incident.assignment?.ambulance;
    const freshCrew =
      link.shareLocation &&
      !['COMPLETED', 'CANCELLED', 'ADMITTED'].includes(incident.status) &&
      incident.assignment?.releasedAt === null &&
      crew?.sharing &&
      crew.locationAt &&
      crew.locationAt.getTime() <= Date.now() &&
      Date.now() - crew.locationAt.getTime() <= 120000;
    res.json(
      SharedTrackingSchema.parse({
        location: link.shareLocation
          ? { latitude: incident.latitude, longitude: incident.longitude }
          : null,
        ambulanceLocation: freshCrew
          ? {
              latitude: crew.latitude,
              longitude: crew.longitude,
              updatedAt: crew.locationAt!.toISOString(),
              accuracy: crew.accuracy,
            }
          : null,
        status: incident.status,
        updatedAt: incident.updatedAt.toISOString(),
        checkedAt: new Date().toISOString(),
        expiresAt: link.expiresAt.toISOString(),
        hospital: incident.reservation?.resource.hospital.name ?? null,
        timeline: incident.history.map((h) => ({
          status: h.status,
          at: h.createdAt.toISOString(),
        })),
      }),
    );
  });
  return router;
}
