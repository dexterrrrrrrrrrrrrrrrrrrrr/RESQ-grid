import express from 'express';
import { VitalInputSchema, type PublicUser } from '@resq/shared';
import type { createDatabase } from './database.js';
import {
  WorkflowError,
  incidentInclude,
  visibleTo,
  serial,
  record,
} from './emergencies.js';
import { fhirBase, sendVitalBundle } from './vitals-fhir.js';
type Database = ReturnType<typeof createDatabase>;
export function createVitalsRouter(
  db: Database,
  publish: (id: string) => Promise<void>,
) {
  const router = express.Router();
  async function access(id: string, user: PublicUser) {
    const incident = await db.emergencyIncident.findUnique({
      where: { id },
      include: incidentInclude,
    });
    if (
      !incident ||
      !['AMBULANCE', 'HOSPITAL', 'COMMAND'].includes(user.role) ||
      !visibleTo(incident, user)
    )
      throw new WorkflowError(
        404,
        'Patient vitals are unavailable for this workspace.',
      );
    return incident;
  }
  async function sync(incidentId: string) {
    const base = fhirBase();
    if (!base) return;
    const incident = await db.emergencyIncident.findUniqueOrThrow({
      where: { id: incidentId },
    });
    const rows = await db.vitalReading.findMany({
      where: { incidentId, fhirSyncedAt: null },
      orderBy: { createdAt: 'asc' },
      take: 1,
    });
    for (const row of rows) {
      try {
        await sendVitalBundle(base, { ...row, patientId: incident.patientId });
        await db.vitalReading.update({
          where: { id: row.id },
          data: { fhirSyncedAt: new Date() },
        });
      } catch {
        break;
      }
    }
  }
  async function view(id: string, user: PublicUser) {
    const incident = await access(id, user);
    const rows = await db.vitalReading.findMany({
      where: { incidentId: id },
      orderBy: [{ measuredAt: 'desc' }, { createdAt: 'desc' }],
      take: 50,
    });
    return {
      fhirConfigured: !!fhirBase(),
      canRecord:
        user.role === 'AMBULANCE' &&
        !['COMPLETED', 'CANCELLED'].includes(incident.status),
      readings: rows.map((r) => ({
        id: r.id,
        measuredAt: r.measuredAt.toISOString(),
        createdAt: r.createdAt.toISOString(),
        source: r.source,
        recordedBy: r.actorName,
        values: r.values,
        fhirSyncedAt: r.fhirSyncedAt?.toISOString() ?? null,
      })),
    };
  }
  router.get('/incidents/:id/vitals', async (req, res) => {
    res.json(await view(req.params.id, res.locals.user));
  });
  router.post('/incidents/:id/vitals', async (req, res) => {
    const user: PublicUser = res.locals.user;
    if (user.role !== 'AMBULANCE')
      throw new WorkflowError(403, 'Only the assigned crew can record vitals.');
    const parsed = VitalInputSchema.safeParse(req.body);
    if (!parsed.success)
      throw new WorkflowError(
        400,
        'Enter measured values within the displayed limits and a valid measurement time.',
      );
    const input = parsed.data,
      measuredAt = new Date(input.measuredAt);
    if (
      measuredAt.getTime() > Date.now() + 60000 ||
      measuredAt.getTime() < Date.now() - 86400000
    )
      throw new WorkflowError(
        400,
        'Measurement time must be within the last 24 hours and cannot be in the future.',
      );
    await serial(db, async (tx) => {
      const incident = await tx.emergencyIncident.findUnique({
        where: { id: req.params.id },
        include: incidentInclude,
      });
      if (!incident || !visibleTo(incident, user))
        throw new WorkflowError(
          404,
          'This patient is not assigned to your crew.',
        );
      const existing = await tx.vitalReading.findUnique({
        where: {
          incidentId_clientKey: {
            incidentId: incident.id,
            clientKey: input.clientKey,
          },
        },
      });
      if (existing) {
        const sameValues =
          Object.entries(input.values).every(
            ([k, v]) => (existing.values as Record<string, unknown>)[k] === v,
          ) &&
          Object.keys(existing.values as object).length ===
            Object.keys(input.values).length;
        if (
          existing.actorId !== user.id ||
          existing.measuredAt.getTime() !== measuredAt.getTime() ||
          !sameValues
        )
          throw new WorkflowError(
            409,
            'This submission key belongs to a different reading. Refresh before recording another.',
          );
        return;
      }
      if (['COMPLETED', 'CANCELLED'].includes(incident.status))
        throw new WorkflowError(
          409,
          'This response is closed. New crew readings are disabled.',
        );
      await tx.vitalReading.create({
        data: {
          incidentId: incident.id,
          clientKey: input.clientKey,
          measuredAt,
          values: input.values,
          actorId: user.id,
          actorName: user.name,
        },
      });
      await record(
        tx,
        incident.id,
        user.id,
        incident.status,
        'Assigned crew recorded manual patient vitals',
      );
    });
    await publish(req.params.id).catch(() => {});
    // Recording stays available even when the separately configured FHIR service is offline.
    await sync(req.params.id);
    await publish(req.params.id).catch(() => {});
    res.status(201).json(await view(req.params.id, user));
  });
  router.post('/incidents/:id/vitals/sync', async (req, res) => {
    await access(req.params.id, res.locals.user);
    await sync(req.params.id);
    await publish(req.params.id).catch(() => {});
    res.json(await view(req.params.id, res.locals.user));
  });
  return router;
}
