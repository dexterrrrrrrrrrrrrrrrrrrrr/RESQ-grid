import { createCapacityReviewRouter } from './capacity-review.js';
import { createCoordinationRouter } from './coordination.js';
import { createVitalsRouter } from './vitals.js';
import { createTrackingRouter } from './tracking.js';
import { createReportsRouter } from './reports.js';
import { createMessagesRouter } from './messages.js';
import { createSosAssistantRouter } from './sos-assistant.js';
import express from 'express';
import { createLiveRouter } from './live.js';
import { fromNodeHeaders } from 'better-auth/node';
import { z } from 'zod';
import {
  AssignmentReadinessSchema,
  CreateIncidentSchema,
  EmergencyStatusSchema,
  IncidentSchema,
  NextStatus,
  PublicUserSchema,
  type PublicUser,
} from '@resq/shared';
import { Prisma } from './generated/prisma/client.js';
import type { createDatabase } from './database.js';
import type { Auth } from './auth.js';
type Database = ReturnType<typeof createDatabase>;
export class WorkflowError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export const incidentInclude = {
  patient: { include: { user: true } },
  assignment: { include: { ambulance: { include: { crew: true } } } },
  reservation: { include: { resource: { include: { hospital: true } } } },
  history: { include: { actor: true }, orderBy: { createdAt: 'asc' as const } },
} satisfies Prisma.EmergencyIncidentInclude;
type Detail = Prisma.EmergencyIncidentGetPayload<{
  include: typeof incidentInclude;
}>;
export function visibleTo(incident: Detail, user: PublicUser) {
  return (
    user.role === 'COMMAND' ||
    (user.role === 'CITIZEN' && incident.patient.userId === user.id) ||
    (user.role === 'AMBULANCE' &&
      incident.assignment?.ambulance.crewId === user.id) ||
    (user.role === 'HOSPITAL' &&
      incident.reservation?.resource.hospital.staffUserId === user.id)
  );
}
export function serializeIncident(row: Detail) {
  return IncidentSchema.parse({
    id: row.id,
    description: row.description,
    sourceLanguage: row.sourceLanguage,
    englishTranslation: row.englishTranslation,
    location: row.location,
    latitude: row.latitude,
    longitude: row.longitude,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    citizenName: row.patient.user.name,
    priority: row.priority,
    requirement: row.requirement,
    decision: row.decision,
    ambulance: row.assignment
      ? {
          id: row.assignment.ambulance.id,
          label: row.assignment.ambulance.label,
          crewName: row.assignment.ambulance.crew?.name ?? null,
          latitude: row.assignment.ambulance.latitude,
          longitude: row.assignment.ambulance.longitude,
          locationAt:
            row.assignment.ambulance.locationAt?.toISOString() ?? null,
          accuracy: row.assignment.ambulance.accuracy,
          sharing: row.assignment.ambulance.sharing,
        }
      : null,
    hospital: row.reservation
      ? {
          id: row.reservation.resource.hospital.id,
          name: row.reservation.resource.hospital.name,
          latitude: row.reservation.resource.hospital.latitude,
          longitude: row.reservation.resource.hospital.longitude,
          confirmation: row.reservation.status,
        }
      : null,
    history: row.history.map((h) => ({
      status: h.status,
      note: h.note,
      actor: h.actor.name,
      at: h.createdAt.toISOString(),
    })),
  });
}
export function distance(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
) {
  const rad = (v: number) => (v * Math.PI) / 180;
  const h =
    Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(rad(a.latitude)) *
      Math.cos(rad(b.latitude)) *
      Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}
export async function serial<T>(
  db: Database,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await db.$transaction(work, {
        isolationLevel: 'Serializable',
        timeout: 10000,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034' &&
        attempt < 3
      )
        continue;
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        ['P2034', 'P2002'].includes(error.code)
      )
        throw new WorkflowError(
          409,
          'The response changed while you were working. Refresh and try again.',
        );
      throw error;
    }
  }
  throw new WorkflowError(409, 'Please refresh and try again.');
}
export async function record(
  tx: Prisma.TransactionClient,
  incidentId: string,
  actorId: string,
  status: Detail['status'],
  note: string,
) {
  await tx.emergencyStatusHistory.create({
    data: { incidentId, actorId, status, note },
  });
  await tx.auditEvent.create({ data: { incidentId, actorId, action: note } });
}
async function assignmentOptions(
  tx: Prisma.TransactionClient,
  incident: { latitude: number; longitude: number; requirement: string },
  includeSynthetic: boolean,
) {
  const ambulances = await tx.ambulance.findMany({
    where: {
      crewId: { not: null },
      crew: { role: 'AMBULANCE' },
      ...(includeSynthetic ? {} : { synthetic: false }),
    },
  });
  const resources = await tx.hospitalResource.findMany({
    where: {
      type: 'GENERAL_BED',
      hospital: {
        staff: { role: 'HOSPITAL' },
        ...(includeSynthetic ? {} : { synthetic: false }),
      },
    },
    include: { hospital: true },
  });
  const available = ambulances.filter((a) => a.status === 'AVAILABLE');
  const fresh = available.filter(
    (a) =>
      includeSynthetic ||
      (a.sharing &&
        a.locationAt &&
        a.locationAt.getTime() >= Date.now() - 120000),
  );
  const crews = fresh
    .filter((a) => distance(incident, a) <= 50)
    .sort(
      (a, b) =>
        distance(incident, a) - distance(incident, b) ||
        a.id.localeCompare(b.id),
    );
  const compatible = resources.filter(
    (r) =>
      distance(incident, r.hospital) <= 50 &&
      (incident.requirement === 'GENERAL' ||
        r.hospital.specialties.includes(incident.requirement)),
  );
  const beds = compatible
    .filter((r) => r.available > 0)
    .sort(
      (a, b) =>
        distance(incident, a.hospital) - distance(incident, b.hospital) ||
        a.id.localeCompare(b.id),
    );
  const blockers: string[] = [];
  if (!ambulances.length)
    blockers.push(
      'Register a real vehicle using an ambulance crew account. Sample vehicles are excluded from live dispatch.',
    );
  else if (!available.length)
    blockers.push(
      'No crewed ambulance is available. The crew must set its vehicle to Available when ready.',
    );
  else if (!fresh.length)
    blockers.push(
      'Ask an available crew to share live location and keep its portal open. A GPS fix from the last 2 minutes is required.',
    );
  else if (!crews.length)
    blockers.push(
      'No available crew with fresh GPS is within 50 km of this request.',
    );
  if (!resources.length)
    blockers.push(
      'Register a real hospital using a hospital-team account. Sample hospitals are excluded from live dispatch.',
    );
  else if (!compatible.length)
    blockers.push(
      `No registered hospital within 50 km supports this request’s ${incident.requirement.toLowerCase()} requirement.`,
    );
  else if (!beds.length)
    blockers.push(
      'No compatible hospital within 50 km has an available general bed. The hospital team must enter its actual bed capacity in Patient care.',
    );
  return {
    ambulance: crews[0],
    resource: beds[0],
    readiness: AssignmentReadinessSchema.parse({
      ready: crews.length > 0 && beds.length > 0,
      checkedAt: new Date().toISOString(),
      radiusKm: 50,
      eligibleCrewCount: crews.length,
      eligibleBedCount: beds.reduce((sum, r) => sum + r.available, 0),
      blockers,
    }),
  };
}
export function createEmergencyRouter(
  db: Database,
  auth: Auth,
  publish: (id: string) => Promise<void>,
  includeSynthetic = false,
  publishNetwork: () => Promise<void> = async () => {},
) {
  const router = express.Router();
  router.use(
    [
      '/incidents',
      '/capacity-reviews',
      '/sos',
      '/reports',
      '/network',
      '/maps',
      '/dispatch',
      '/planning',
      '/coverage',
      '/team',
      '/hospital',
      '/telemetry',
      '/rtc',
    ],
    async (req, res, next) => {
      try {
        if (req.method !== 'GET') {
          const origin = req.get('Origin');
          if (!origin || !auth.options.trustedOrigins?.includes(origin)) {
            res.status(403).json({ message: 'Request origin is not trusted.' });
            return;
          }
        }
        const session = await auth.api.getSession({
          headers: fromNodeHeaders(req.headers),
        });
        if (!session) {
          res.status(401).json({ message: 'Please sign in again.' });
          return;
        }
        res.locals.user = PublicUserSchema.parse(session.user);
        next();
      } catch (error) {
        next(error);
      }
    },
  );
  router.use((req, res, next) => {
    if (
      req.method === 'POST' &&
      /^\/(network\/(vehicle|hospital)|telemetry(\/stop)?|hospital\/(doctors|resources\/[^/]+\/capacity|patients\/[^/]+\/discharge))$/.test(
        req.path,
      )
    ) {
      res.once('finish', () => {
        if (res.statusCode >= 200 && res.statusCode < 300)
          void publishNetwork().catch(() => {});
      });
    }
    next();
  });
  router.use(
    createCoordinationRouter(db, publish, includeSynthetic, publishNetwork),
  );
  router.use(createCapacityReviewRouter(db, publish, includeSynthetic));
  router.use(createVitalsRouter(db, publish));
  router.use(createTrackingRouter(db));
  router.use(createSosAssistantRouter());
  router.use(createReportsRouter(db));
  router.use(createMessagesRouter(db, publish));
  router.get('/incidents', async (_req, res) => {
    const user: PublicUser = res.locals.user;
    const where: Prisma.EmergencyIncidentWhereInput =
      user.role === 'COMMAND'
        ? {}
        : user.role === 'CITIZEN'
          ? { patient: { userId: user.id } }
          : user.role === 'AMBULANCE'
            ? { assignment: { ambulance: { crewId: user.id } } }
            : {
                reservation: {
                  resource: { hospital: { staffUserId: user.id } },
                },
              };
    const rows = await db.emergencyIncident.findMany({
      where: {
        AND: [
          where,
          ...(includeSynthetic
            ? []
            : [{ patient: { user: { synthetic: false } } }]),
        ],
      },
      include: incidentInclude,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json(rows.map(serializeIncident));
  });
  router.get('/network', async (_req, res) => {
    const user: PublicUser = res.locals.user;
    if (user.role === 'CITIZEN') {
      res.status(403).json({ message: 'This view is for response teams.' });
      return;
    }
    const hospitals =
      user.role === 'AMBULANCE'
        ? []
        : await db.hospital.findMany({
            where: {
              ...(user.role === 'HOSPITAL' ? { staffUserId: user.id } : {}),
              ...(includeSynthetic ? {} : { synthetic: false }),
            },
            select: {
              id: true,
              name: true,
              address: true,
              synthetic: true,
              latitude: true,
              longitude: true,
              specialties: true,
              resources: {
                select: {
                  id: true,
                  type: true,
                  total: true,
                  available: true,
                  reserved: true,
                  occupied: true,
                  updatedAt: true,
                },
              },
            },
            orderBy: { name: 'asc' },
          });
    const ambulances =
      user.role === 'HOSPITAL'
        ? []
        : await db.ambulance.findMany({
            where: {
              ...(user.role === 'AMBULANCE' ? { crewId: user.id } : {}),
              ...(includeSynthetic ? {} : { synthetic: false }),
            },
            select: {
              id: true,
              label: true,
              status: true,
              synthetic: true,
              latitude: true,
              longitude: true,
              locationAt: true,
              accuracy: true,
              sharing: true,
            },
            orderBy: { label: 'asc' },
          });
    res.json({ hospitals, ambulances });
  });
  router.get('/incidents/:id', async (req, res) => {
    const row = await db.emergencyIncident.findUnique({
      where: { id: req.params.id },
      include: incidentInclude,
    });
    if (!row || !visibleTo(row, res.locals.user)) {
      res.status(404).json({ message: 'Request not found.' });
      return;
    }
    res.json(serializeIncident(row));
  });
  router.post('/incidents', async (req, res) => {
    const user: PublicUser = res.locals.user;
    if (user.role !== 'CITIZEN')
      throw new WorkflowError(
        403,
        'Only citizens can create an emergency request.',
      );
    const parsed = CreateIncidentSchema.safeParse(req.body);
    if (!parsed.success)
      throw new WorkflowError(400, parsed.error.issues[0].message);
    const input = parsed.data;
    const result = await serial(db, async (tx) => {
      const existing = await tx.emergencyIncident.findUnique({
        where: { requestKey: input.requestKey },
        include: incidentInclude,
      });
      if (existing) {
        if (existing.patient.userId !== user.id)
          throw new WorkflowError(
            409,
            'This request reference is already in use.',
          );
        return existing;
      }
      const active = await tx.emergencyIncident.count({
        where: {
          patient: { userId: user.id },
          status: { notIn: ['COMPLETED', 'CANCELLED'] },
        },
      });
      if (active >= 3)
        throw new WorkflowError(
          409,
          'You already have three active requests. Please check your existing requests.',
        );
      const patient = await tx.patient.upsert({
        where: { userId: user.id },
        create: { userId: user.id },
        update: {},
      });
      const row = await tx.emergencyIncident.create({
        data: { ...input, patientId: patient.id },
      });
      await record(
        tx,
        row.id,
        user.id,
        'REQUESTED',
        'Emergency request received',
      );
      return tx.emergencyIncident.findUniqueOrThrow({
        where: { id: row.id },
        include: incidentInclude,
      });
    });
    res.status(201).json(serializeIncident(result));
    void publish(result.id).catch(() => {});
  });
  router.get('/incidents/:id/assignment-readiness', async (req, res) => {
    if (res.locals.user.role !== 'COMMAND')
      throw new WorkflowError(
        403,
        'Only the command center can check dispatch readiness.',
      );
    const incident = await db.emergencyIncident.findUnique({
      where: { id: req.params.id },
    });
    if (!incident) throw new WorkflowError(404, 'Request not found.');
    if (incident.status !== 'REQUESTED')
      throw new WorkflowError(
        409,
        'This request is already assigned or closed.',
      );
    const { readiness } = await assignmentOptions(
      db,
      incident,
      includeSynthetic,
    );
    res.json(readiness);
  });
  router.post('/incidents/:id/assign', async (req, res) => {
    const user: PublicUser = res.locals.user;
    if (user.role !== 'COMMAND')
      throw new WorkflowError(
        403,
        'Only the command center can assign response teams.',
      );
    const row = await serial(db, async (tx) => {
      const incident = await tx.emergencyIncident.findUnique({
        where: { id: req.params.id },
        include: incidentInclude,
      });
      if (!incident) throw new WorkflowError(404, 'Request not found.');
      if (incident.status !== 'REQUESTED')
        throw new WorkflowError(
          409,
          'This request is already assigned or closed.',
        );
      const { ambulance, resource, readiness } = await assignmentOptions(
        tx,
        incident,
        includeSynthetic,
      );
      if (!ambulance || !resource)
        throw new WorkflowError(409, readiness.blockers.join(' '));
      const a = await tx.ambulance.updateMany({
        where: { id: ambulance.id, status: 'AVAILABLE' },
        data: { status: 'ASSIGNED' },
      });
      const h = await tx.hospitalResource.updateMany({
        where: { id: resource.id, available: { gt: 0 } },
        data: { available: { decrement: 1 }, reserved: { increment: 1 } },
      });
      const i = await tx.emergencyIncident.updateMany({
        where: { id: incident.id, status: 'REQUESTED' },
        data: { status: 'ASSIGNED' },
      });
      if (a.count !== 1 || h.count !== 1 || i.count !== 1)
        throw new WorkflowError(
          409,
          'A resource was just assigned. Please try again.',
        );
      await tx.ambulanceAssignment.create({
        data: { incidentId: incident.id, ambulanceId: ambulance.id },
      });
      await tx.hospitalReservation.create({
        data: { incidentId: incident.id, resourceId: resource.id },
      });
      await record(
        tx,
        incident.id,
        user.id,
        'ASSIGNED',
        `Assigned ${ambulance.label}; bed reserved at ${resource.hospital.name}`,
      );
      return tx.emergencyIncident.findUniqueOrThrow({
        where: { id: incident.id },
        include: incidentInclude,
      });
    });
    res.json(serializeIncident(row));
    void publish(row.id).catch(() => {});
  });
  router.post('/incidents/:id/confirm', async (req, res) => {
    const user: PublicUser = res.locals.user;
    if (user.role !== 'HOSPITAL')
      throw new WorkflowError(
        403,
        'Only hospital staff can confirm admission requests.',
      );
    const row = await serial(db, async (tx) => {
      const incident = await tx.emergencyIncident.findUnique({
        where: { id: req.params.id },
        include: incidentInclude,
      });
      if (!incident || !visibleTo(incident, user))
        throw new WorkflowError(404, 'Request not found.');
      if (
        !incident.reservation ||
        incident.reservation.status !== 'PENDING' ||
        ['COMPLETED', 'CANCELLED'].includes(incident.status)
      )
        throw new WorkflowError(
          409,
          'This hospital request has already been processed.',
        );
      await tx.hospitalReservation.update({
        where: { id: incident.reservation.id },
        data: { status: 'CONFIRMED' },
      });
      await record(
        tx,
        incident.id,
        user.id,
        incident.status,
        'Hospital confirmed incoming patient',
      );
      return tx.emergencyIncident.findUniqueOrThrow({
        where: { id: incident.id },
        include: incidentInclude,
      });
    });
    res.json(serializeIncident(row));
    void publish(row.id).catch(() => {});
  });
  router.post('/incidents/:id/status', async (req, res) => {
    const user: PublicUser = res.locals.user;
    const target = z
      .object({
        status: EmergencyStatusSchema,
        mutationKey: z.string().uuid().optional(),
        expectedStatus: EmergencyStatusSchema.optional(),
      })
      .safeParse(req.body);
    if (!target.success)
      throw new WorkflowError(400, 'Choose a valid response status.');
    const row = await serial(db, async (tx) => {
      const incident = await tx.emergencyIncident.findUnique({
        where: { id: req.params.id },
        include: incidentInclude,
      });
      if (!incident || !visibleTo(incident, user))
        throw new WorkflowError(404, 'Request not found.');
      const fingerprint = JSON.stringify({
        status: target.data.status,
        expectedStatus: target.data.expectedStatus,
      });
      if (target.data.mutationKey) {
        const receipt = await tx.mutationReceipt.findUnique({
          where: { id: target.data.mutationKey },
        });
        if (receipt) {
          if (
            receipt.actorId !== user.id ||
            receipt.incidentId !== incident.id ||
            receipt.fingerprint !== fingerprint
          )
            throw new WorkflowError(
              409,
              'Operation reference is already in use.',
            );
          return incident;
        }
      }
      if (
        target.data.expectedStatus &&
        target.data.expectedStatus !== incident.status
      )
        throw new WorkflowError(
          409,
          'The request changed while you were offline. Review its current status.',
        );
      const status = target.data.status;
      const canCancel =
        user.role === 'CITIZEN' &&
        incident.status === 'REQUESTED' &&
        status === 'CANCELLED';
      const canAdmit =
        user.role === 'HOSPITAL' &&
        incident.status === 'ARRIVED' &&
        status === 'COMPLETED';
      const canAdvance =
        user.role === 'AMBULANCE' &&
        NextStatus[incident.status] === status &&
        status !== 'COMPLETED';
      if (!canCancel && !canAdmit && !canAdvance)
        throw new WorkflowError(
          409,
          'This status change is not allowed for your role or the current request.',
        );
      if (
        ['TO_HOSPITAL', 'COMPLETED'].includes(status) &&
        incident.reservation?.status !== 'CONFIRMED'
      )
        throw new WorkflowError(
          409,
          'The hospital must confirm the incoming patient first.',
        );
      const update = await tx.emergencyIncident.updateMany({
        where: { id: incident.id, status: incident.status },
        data: { status },
      });
      if (update.count !== 1)
        throw new WorkflowError(
          409,
          'This request was updated. Refresh and try again.',
        );
      if (canAdmit && incident.assignment && incident.reservation) {
        await tx.ambulanceAssignment.update({
          where: { id: incident.assignment.id },
          data: { releasedAt: new Date() },
        });
        await tx.ambulance.update({
          where: { id: incident.assignment.ambulanceId },
          data: { status: 'AVAILABLE' },
        });
        await tx.hospitalReservation.update({
          where: { id: incident.reservation.id },
          data: { status: 'ADMITTED' },
        });
        await tx.hospitalResource.update({
          where: { id: incident.reservation.resourceId },
          data: { reserved: { decrement: 1 }, occupied: { increment: 1 } },
        });
      }
      if (canAdmit)
        await tx.careRecord.upsert({
          where: { incidentId: incident.id },
          create: { incidentId: incident.id, admittedAt: new Date() },
          update: { admittedAt: new Date() },
        });
      if (target.data.mutationKey)
        await tx.mutationReceipt.create({
          data: {
            id: target.data.mutationKey,
            actorId: user.id,
            incidentId: incident.id,
            fingerprint,
          },
        });
      const notes: Record<string, string> = {
        ACCEPTED: 'Crew accepted the assignment',
        EN_ROUTE: 'Crew is on the way',
        AT_SCENE: 'Crew arrived at the scene',
        TO_HOSPITAL: 'Patient is travelling to hospital',
        ARRIVED: 'Crew arrived at the hospital',
        COMPLETED:
          'Hospital admitted the patient; emergency response completed',
        CANCELLED: 'Citizen cancelled the unassigned request',
      };
      await record(tx, incident.id, user.id, status, notes[status]);
      return tx.emergencyIncident.findUniqueOrThrow({
        where: { id: incident.id },
        include: incidentInclude,
      });
    });
    res.json(serializeIncident(row));
    void publish(row.id).catch(() => {});
  });
  router.use(createLiveRouter(db, publish, includeSynthetic));
  router.use(
    (
      error: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (error instanceof WorkflowError) {
        res.status(error.status).json({ message: error.message });
        return;
      }
      next(error);
    },
  );
  return router;
}
