import express from 'express';
import { z } from 'zod';
import { ReadinessInputSchema, type PublicUser } from '@resq/shared';
import type { createDatabase } from './database.js';
import {
  distance,
  incidentInclude,
  record,
  serial,
  visibleTo,
  WorkflowError,
} from './emergencies.js';
import { escalationReasons } from './response-escalations.js';
type Database = ReturnType<typeof createDatabase>;
export function createCoordinationRouter(
  db: Database,
  publish: (id: string) => Promise<void>,
  includeSynthetic: boolean,
  publishNetwork: () => Promise<void>,
) {
  const router = express.Router();
  function command(user: PublicUser) {
    if (user.role !== 'COMMAND')
      throw new WorkflowError(
        403,
        'Only command staff can manage escalations.',
      );
  }
  async function access(id: string, user: PublicUser) {
    const row = await db.emergencyIncident.findUnique({
      where: { id },
      include: incidentInclude,
    });
    if (
      !row ||
      !['COMMAND', 'AMBULANCE', 'HOSPITAL'].includes(user.role) ||
      !visibleTo(row, user)
    )
      throw new WorkflowError(404, 'Response coordination is unavailable.');
    return row;
  }
  router.get('/incidents/review-alerts', async (_req, res) => {
    command(res.locals.user);
    const rows = await db.emergencyIncident.findMany({
      where: {
        status: { notIn: ['COMPLETED', 'CANCELLED'] },
        ...(includeSynthetic
          ? {}
          : { patient: { user: { synthetic: false } } }),
      },
      include: { ...incidentInclude, escalationAcknowledgements: true },
      orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
      take: 201,
    });
    const now = Date.now();
    res.json({
      checkedAt: new Date(now).toISOString(),
      limited: rows.length > 200,
      alerts: rows.slice(0, 200).flatMap((row) =>
        escalationReasons(row, now).map((alert) => {
          const ack = row.escalationAcknowledgements.find(
            (a) => a.kind === alert.kind && a.occurrence === alert.occurrence,
          );
          return {
            ...alert,
            incidentId: row.id,
            priority: row.priority,
            acknowledgedAt: ack?.acknowledgedAt.toISOString() ?? null,
            acknowledgedBy: ack?.actorName ?? null,
          };
        }),
      ),
    });
  });
  router.post('/incidents/:id/review-alerts/acknowledge', async (req, res) => {
    const user: PublicUser = res.locals.user;
    command(user);
    const parsed = z
      .object({ kind: z.string().max(40), occurrence: z.string().max(250) })
      .strict()
      .safeParse(req.body);
    if (!parsed.success) throw new WorkflowError(400, 'Invalid review input.');
    const input = parsed.data;
    await serial(db, async (tx) => {
      const row = await tx.emergencyIncident.findUnique({
        where: { id: req.params.id },
        include: incidentInclude,
      });
      const alert =
        row &&
        escalationReasons(row, Date.now()).find(
          (a) => a.kind === input.kind && a.occurrence === input.occurrence,
        );
      if (!row || !alert)
        throw new WorkflowError(
          409,
          'This alert changed or resolved. Refresh before acknowledging.',
        );
      const old = await tx.escalationAcknowledgement.findUnique({
        where: { incidentId_kind: { incidentId: row.id, kind: alert.kind } },
      });
      if (old?.occurrence === alert.occurrence) return;
      await tx.escalationAcknowledgement.upsert({
        where: { incidentId_kind: { incidentId: row.id, kind: alert.kind } },
        create: {
          incidentId: row.id,
          ...input,
          actorId: user.id,
          actorName: user.name,
        },
        update: {
          ...input,
          actorId: user.id,
          actorName: user.name,
          acknowledgedAt: new Date(),
        },
      });
      await record(
        tx,
        row.id,
        user.id,
        row.status,
        `Command acknowledged: ${alert.reason}`,
      );
    });
    await publish(req.params.id).catch(() => {});
    res.json({ acknowledged: true });
  });
  async function candidates(incident: {
    latitude: number;
    longitude: number;
    assignment: { ambulanceId: string } | null;
  }) {
    return (
      await db.ambulance.findMany({
        where: {
          status: 'AVAILABLE',
          sharing: true,
          locationAt: {
            gte: new Date(Date.now() - 120000),
            lte: new Date(Date.now() + 60000),
          },
          crew: { role: 'AMBULANCE' },
          assignments: { none: { releasedAt: null } },
          ...(includeSynthetic ? {} : { synthetic: false }),
        },
        include: { crew: true },
      })
    )
      .filter(
        (a) =>
          a.id !== incident.assignment?.ambulanceId &&
          distance(incident, a) <= 50,
      )
      .map((a) => ({
        id: a.id,
        label: a.label,
        crewName: a.crew!.name,
        distanceKm: distance(incident, a),
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, 10);
  }
  router.get('/incidents/:id/reassignment-options', async (req, res) => {
    command(res.locals.user);
    const row = await access(req.params.id, res.locals.user);
    if (
      !row.assignment ||
      !escalationReasons(row, Date.now()).some((a) => a.kind === 'CREW_WAIT')
    )
      throw new WorkflowError(
        409,
        'Reviewed replacement is available only for an unaccepted assignment delayed by at least 2 minutes.',
      );
    res.json({
      assignmentId: row.assignment.id,
      candidates: await candidates(row),
    });
  });
  router.post('/incidents/:id/reassign', async (req, res) => {
    const user: PublicUser = res.locals.user;
    command(user);
    const parsed = z
      .object({
        assignmentId: z.string().uuid(),
        ambulanceId: z.string().uuid(),
        reviewed: z.literal(true),
      })
      .strict()
      .safeParse(req.body);
    if (!parsed.success) throw new WorkflowError(400, 'Invalid review input.');
    const input = parsed.data;
    await serial(db, async (tx) => {
      const row = await tx.emergencyIncident.findUnique({
        where: { id: req.params.id },
        include: incidentInclude,
      });
      if (
        !row?.assignment ||
        row.assignment.id !== input.assignmentId ||
        row.assignment.releasedAt ||
        !escalationReasons(row, Date.now()).some((a) => a.kind === 'CREW_WAIT')
      )
        throw new WorkflowError(
          409,
          'Assignment changed or was accepted. Refresh before replacing the crew.',
        );
      if (
        await tx.consultation.count({
          where: {
            incidentId: row.id,
            endedAt: null,
            createdAt: { gte: new Date(Date.now() - 1800000) },
          },
        })
      )
        throw new WorkflowError(
          409,
          'End the open crew-hospital consultation before replacing this crew.',
        );
      const next = await tx.ambulance.findUnique({
        where: { id: input.ambulanceId },
        include: { crew: true },
      });
      const now = Date.now();
      if (
        !next ||
        next.id === row.assignment.ambulanceId ||
        next.status !== 'AVAILABLE' ||
        next.crew?.role !== 'AMBULANCE' ||
        (!includeSynthetic && next.synthetic) ||
        !next.sharing ||
        !next.locationAt ||
        now - next.locationAt.getTime() > 120000 ||
        next.locationAt.getTime() > now + 60000 ||
        distance(row, next) > 50 ||
        (await tx.ambulanceAssignment.count({
          where: { ambulanceId: next.id, releasedAt: null },
        }))
      )
        throw new WorkflowError(
          409,
          'Replacement crew is no longer eligible. Refresh the choices.',
        );
      await tx.ambulance.update({
        where: { id: row.assignment.ambulanceId },
        data: {
          status:
            row.assignment.ambulance.sharing &&
            row.assignment.ambulance.locationAt &&
            now - row.assignment.ambulance.locationAt.getTime() <= 120000
              ? 'AVAILABLE'
              : 'OFFLINE',
        },
      });
      await tx.ambulance.update({
        where: { id: next.id },
        data: { status: 'ASSIGNED' },
      });
      await tx.ambulanceAssignment.delete({ where: { id: row.assignment.id } });
      await tx.ambulanceAssignment.create({
        data: { incidentId: row.id, ambulanceId: next.id },
      });
      await tx.emergencyIncident.update({
        where: { id: row.id },
        data: {
          decision: `Command-reviewed replacement: ${row.assignment.ambulance.label} → ${next.label}. Hospital reservation retained.`,
        },
      });
      await record(
        tx,
        row.id,
        user.id,
        row.status,
        `Command replaced unaccepted crew ${row.assignment.ambulance.label} with ${next.label}; hospital bed reservation unchanged`,
      );
    });
    await publish(req.params.id).catch(() => {});
    await publishNetwork().catch(() => {});
    res.json({ reassigned: true });
  });
  router.get('/incidents/:id/hospital-readiness', async (req, res) => {
    const user: PublicUser = res.locals.user;
    const incident = await access(req.params.id, user);
    const [saved, doctors] = await Promise.all([
      db.hospitalReadiness.findUnique({
        where: { incidentId: incident.id },
        include: { doctor: true },
      }),
      incident.reservation
        ? db.doctor.findMany({
            where: {
              hospitalId: incident.reservation.resource.hospitalId,
              active: true,
            },
            select: { id: true, name: true, specialty: true },
            orderBy: { name: 'asc' },
          })
        : Promise.resolve([]),
    ]);
    const confirmed = incident.reservation?.status === 'CONFIRMED';
    res.json({
      canEdit:
        user.role === 'HOSPITAL' &&
        !['COMPLETED', 'CANCELLED'].includes(incident.status),
      hospitalConfirmed: confirmed,
      ready: !!(
        !['COMPLETED', 'CANCELLED'].includes(incident.status) &&
        confirmed &&
        saved?.bedReady &&
        saved.equipmentReady &&
        saved.doctor?.active
      ),
      version: saved?.version ?? 0,
      bedReady: saved?.bedReady ?? false,
      equipmentReady: saved?.equipmentReady ?? false,
      doctorId: saved?.doctorId ?? null,
      doctorName: saved?.doctor?.active ? saved.doctor.name : null,
      instructions: saved?.instructions ?? '',
      updatedAt: saved?.updatedAt.toISOString() ?? null,
      updatedBy: saved?.actorName ?? null,
      doctors: user.role === 'HOSPITAL' ? doctors : [],
    });
  });
  router.post('/incidents/:id/hospital-readiness', async (req, res) => {
    const user: PublicUser = res.locals.user;
    if (user.role !== 'HOSPITAL')
      throw new WorkflowError(
        403,
        'Only the receiving hospital can update readiness.',
      );
    const parsed = ReadinessInputSchema.safeParse(req.body);
    if (!parsed.success)
      throw new WorkflowError(
        400,
        'Check the readiness checklist and version.',
      );
    const { version, ...input } = parsed.data;
    await serial(db, async (tx) => {
      const row = await tx.emergencyIncident.findUnique({
        where: { id: req.params.id },
        include: incidentInclude,
      });
      if (!row?.reservation || !visibleTo(row, user))
        throw new WorkflowError(404, 'Receiving hospital response not found.');
      if (['COMPLETED', 'CANCELLED'].includes(row.status))
        throw new WorkflowError(
          409,
          'This response is closed. Readiness is read-only.',
        );
      const old = await tx.hospitalReadiness.findUnique({
        where: { incidentId: row.id },
      });
      if ((old?.version ?? 0) !== version)
        throw new WorkflowError(
          409,
          'Readiness changed. Reload the latest checklist before saving.',
        );
      if (
        input.doctorId &&
        !(await tx.doctor.findFirst({
          where: {
            id: input.doctorId,
            hospitalId: row.reservation.resource.hospitalId,
            active: true,
          },
        }))
      )
        throw new WorkflowError(
          400,
          'Select an active clinician from this hospital directory.',
        );
      const data = {
        ...input,
        actorId: user.id,
        actorName: user.name,
        version: version + 1,
      };
      if (old)
        await tx.hospitalReadiness.update({
          where: { incidentId: row.id },
          data,
        });
      else
        await tx.hospitalReadiness.create({
          data: { incidentId: row.id, ...data },
        });
      await record(
        tx,
        row.id,
        user.id,
        row.status,
        'Receiving hospital updated bed, clinician, equipment and arrival readiness',
      );
    });
    await publish(req.params.id).catch(() => {});
    res.json({ saved: true });
  });
  return router;
}
