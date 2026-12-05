import { createCoverageRouter } from './coverage.js';
import { createHandoverRouter } from './handover.js';
import { createHospitalRouter } from './hospital.js';
import { createConsultationRouter } from './consultations.js';
import { createPlanningRouter } from './planning.js';
import express from 'express';
import { z } from 'zod';
import {
  CoordinatesSchema,
  PositionSchema,
  HospitalInputSchema,
  VehicleInputSchema,
  ClinicalRequirementSchema,
  type PublicUser,
} from '@resq/shared';
import type { createDatabase } from './database.js';
import {
  WorkflowError,
  serial,
  record,
  incidentInclude,
  visibleTo,
  serializeIncident,
} from './emergencies.js';
import { searchPlaces, roadRoute } from './maps.js';
type Database = ReturnType<typeof createDatabase>;
export const AllocationSchema = z.object({
  incidentId: z.string(),
  ambulanceId: z.string(),
  resourceId: z.string(),
  pickupKm: z.number().nonnegative(),
  transportKm: z.number().nonnegative(),
  priority: z.number(),
  reason: z.string(),
});
export const SolutionSchema = z.object({
  status: z.string(),
  optimal: z.boolean(),
  assignments: z.array(AllocationSchema).max(20),
  unassigned: z.array(z.string()),
  distanceKm: z.number(),
  baseline: z.object({ assigned: z.number(), distanceKm: z.number() }),
  components: z.number(),
  basis: z.string(),
});
export type Solution = z.infer<typeof SolutionSchema>;
export async function problemSnapshot(db: Database, includeSynthetic = false) {
  const [incidents, ambulances, resources] = await Promise.all([
    db.emergencyIncident.findMany({
      where: {
        status: 'REQUESTED',
        ...(includeSynthetic
          ? {}
          : { patient: { user: { synthetic: false } } }),
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
      take: 20,
    }),
    db.ambulance.findMany({
      where: {
        status: 'AVAILABLE',
        crew: { role: 'AMBULANCE' },
        ...(includeSynthetic
          ? {}
          : {
              synthetic: false,
              sharing: true,
              locationAt: { gte: new Date(Date.now() - 120000) },
            }),
      },
      orderBy: { id: 'asc' },
      take: 20,
    }),
    db.hospitalResource.findMany({
      where: {
        available: { gt: 0 },
        type: 'GENERAL_BED',
        hospital: {
          staff: { role: 'HOSPITAL' },
          ...(includeSynthetic ? {} : { synthetic: false }),
        },
      },
      include: { hospital: true },
      orderBy: { id: 'asc' },
      take: 20,
    }),
  ]);
  return {
    incidents: incidents.map((i) => ({
      id: i.id,
      latitude: i.latitude,
      longitude: i.longitude,
      priority: i.priority,
      requirement: i.requirement,
    })),
    ambulances: ambulances.map((a) => ({
      id: a.id,
      latitude: a.latitude,
      longitude: a.longitude,
    })),
    hospitals: resources.map((r) => ({
      id: r.id,
      latitude: r.hospital.latitude,
      longitude: r.hospital.longitude,
      capacity: r.available,
      specialties: r.hospital.specialties,
    })),
  };
}
export async function optimizeProblem(problem: unknown) {
  try {
    const response = await fetch(
      `${process.env.INTELLIGENCE_URL ?? 'http://127.0.0.1:8000'}/optimize`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Token': process.env.INTELLIGENCE_TOKEN ?? '',
        },
        body: JSON.stringify(problem),
        signal: AbortSignal.timeout(7000),
      },
    );
    if (!response.ok) throw new Error('Optimizer unavailable');
    return SolutionSchema.parse(await response.json());
  } catch {
    throw new WorkflowError(
      503,
      'The optimization service is unavailable. No assignments were changed.',
    );
  }
}
export async function commitAllocation(
  db: Database,
  allocations: Solution['assignments'],
  actorId: string,
  includeSynthetic = false,
) {
  return serial(db, async (tx) => {
    const rows = [];
    for (const a of allocations) {
      const incident = await tx.emergencyIncident.findUnique({
        where: { id: a.incidentId },
      });
      const ambulance = await tx.ambulance.findUnique({
        where: { id: a.ambulanceId },
        include: { crew: true },
      });
      const resource = await tx.hospitalResource.findUnique({
        where: { id: a.resourceId },
        include: { hospital: { include: { staff: true } } },
      });
      if (
        !incident ||
        incident.status !== 'REQUESTED' ||
        !ambulance ||
        ambulance.status !== 'AVAILABLE' ||
        ambulance.crew?.role !== 'AMBULANCE' ||
        !resource ||
        resource.available < 1 ||
        resource.type !== 'GENERAL_BED' ||
        resource.hospital.staff.role !== 'HOSPITAL' ||
        (incident.requirement !== 'GENERAL' &&
          !resource.hospital.specialties.includes(incident.requirement))
      )
        throw new WorkflowError(
          409,
          'Network availability changed. Recalculate before assigning.',
        );
      if (
        !includeSynthetic &&
        (ambulance.synthetic ||
          resource.hospital.synthetic ||
          !ambulance.sharing ||
          !ambulance.locationAt ||
          ambulance.locationAt.getTime() < Date.now() - 120000)
      )
        throw new WorkflowError(
          409,
          'Crew location is stale or unavailable. Recalculate after a fresh GPS update.',
        );
      const decision = `Joint optimization: urgency ${incident.priority}; ${a.pickupKm.toFixed(2)} km pickup + ${a.transportKm.toFixed(2)} km hospital, straight-line. ${a.reason}`;
      if (
        (
          await tx.emergencyIncident.updateMany({
            where: { id: incident.id, status: 'REQUESTED' },
            data: { status: 'ASSIGNED', decision },
          })
        ).count !== 1
      )
        throw new WorkflowError(409, 'Incident changed. Recalculate.');
      if (
        (
          await tx.ambulance.updateMany({
            where: { id: ambulance.id, status: 'AVAILABLE' },
            data: { status: 'ASSIGNED' },
          })
        ).count !== 1
      )
        throw new WorkflowError(
          409,
          'Crew was assigned elsewhere. Recalculate.',
        );
      if (
        (
          await tx.hospitalResource.updateMany({
            where: { id: resource.id, available: { gt: 0 } },
            data: { available: { decrement: 1 }, reserved: { increment: 1 } },
          })
        ).count !== 1
      )
        throw new WorkflowError(409, 'Bed capacity changed. Recalculate.');
      await tx.ambulanceAssignment.create({
        data: { incidentId: incident.id, ambulanceId: ambulance.id },
      });
      await tx.hospitalReservation.create({
        data: { incidentId: incident.id, resourceId: resource.id },
      });
      await record(
        tx,
        incident.id,
        actorId,
        'ASSIGNED',
        `Assigned ${ambulance.label}; bed reserved at ${resource.hospital.name}`,
      );
      rows.push(
        await tx.emergencyIncident.findUniqueOrThrow({
          where: { id: incident.id },
          include: incidentInclude,
        }),
      );
    }
    return rows;
  });
}
export function createLiveRouter(
  db: Database,
  publish: (id: string) => Promise<void>,
  includeSynthetic = false,
) {
  const router = express.Router();
  const plans = new Map<
    string,
    { expires: number; solution: Solution; signature: string }
  >();
  const user = (res: express.Response) => res.locals.user as PublicUser;
  const only = (res: express.Response, roles: string[]) => {
    if (!roles.includes(user(res).role))
      throw new WorkflowError(
        403,
        'This action is not available for your role.',
      );
  };
  const notify = async (ids: string[]) => {
    await Promise.all(ids.map((id) => publish(id).catch(() => {})));
  };
  router.get('/maps/search', async (req, res) => {
    const q = z.string().trim().min(3).max(160).safeParse(req.query.q);
    if (!q.success)
      throw new WorkflowError(
        400,
        'Enter at least three characters to search.',
      );
    res.json(await searchPlaces(q.data));
  });
  router.get('/incidents/:id/route', async (req, res) => {
    const row = await db.emergencyIncident.findUnique({
      where: { id: req.params.id },
      include: incidentInclude,
    });
    if (!row || !visibleTo(row, user(res)))
      throw new WorkflowError(404, 'Request not found.');
    const a = row.assignment?.ambulance;
    const h = row.reservation?.resource.hospital;
    if (!a || !h)
      throw new WorkflowError(
        409,
        'A crew and hospital must be assigned before requesting a road route.',
      );
    const points = ['TO_HOSPITAL', 'ARRIVED', 'COMPLETED'].includes(row.status)
      ? [a, h]
      : [a, row, h];
    res.json(await roadRoute(points));
  });
  router.post('/telemetry', async (req, res) => {
    only(res, ['AMBULANCE']);
    const parsed = PositionSchema.safeParse(req.body);
    if (!parsed.success) throw new WorkflowError(400, 'Invalid location fix.');
    const p = parsed.data;
    const timestamp = new Date(p.timestamp);
    if (
      timestamp.getTime() < Date.now() - 60000 ||
      timestamp.getTime() > Date.now() + 10000
    )
      throw new WorkflowError(
        400,
        'GPS fix is stale. Wait for a current position.',
      );
    const a = await db.ambulance.findUnique({
      where: { crewId: user(res).id },
    });
    if (!a || a.synthetic)
      throw new WorkflowError(409, 'Register your response vehicle first.');
    const changed = await db.ambulance.updateMany({
      where: {
        id: a.id,
        OR: [{ locationAt: null }, { locationAt: { lt: timestamp } }],
      },
      data: {
        latitude: p.latitude,
        longitude: p.longitude,
        accuracy: p.accuracy,
        locationAt: timestamp,
        sharing: true,
      },
    });
    if (!changed.count)
      throw new WorkflowError(409, 'A newer location is already saved.');
    const active = await db.ambulanceAssignment.findMany({
      where: { ambulanceId: a.id, releasedAt: null },
      select: { incidentId: true },
    });
    res.json({ savedAt: timestamp.toISOString() });
    await notify(active.map((i) => i.incidentId));
  });
  router.post('/telemetry/stop', async (_req, res) => {
    only(res, ['AMBULANCE']);
    await db.ambulance.updateMany({
      where: { crewId: user(res).id },
      data: { sharing: false },
    });
    res.json({ stopped: true });
    const active = await db.ambulanceAssignment.findMany({
      where: { ambulance: { crewId: user(res).id }, releasedAt: null },
    });
    await notify(active.map((i) => i.incidentId));
  });
  router.post('/network/vehicle', async (req, res) => {
    only(res, ['AMBULANCE']);
    const parsed = VehicleInputSchema.safeParse(req.body);
    if (!parsed.success)
      throw new WorkflowError(400, 'Choose a vehicle label and availability.');
    const existing = await db.ambulance.findUnique({
      where: { crewId: user(res).id },
    });
    if (existing?.status === 'ASSIGNED')
      throw new WorkflowError(
        409,
        'Finish your active response before changing vehicle availability.',
      );
    const a = await db.ambulance.upsert({
      where: { crewId: user(res).id },
      update: { ...parsed.data, synthetic: false },
      create: {
        ...parsed.data,
        crewId: user(res).id,
        latitude: 0,
        longitude: 0,
        synthetic: false,
      },
    });
    res.json({ id: a.id });
  });
  router.post('/network/hospital', async (req, res) => {
    only(res, ['HOSPITAL']);
    const parsed = HospitalInputSchema.safeParse(req.body);
    if (!parsed.success)
      throw new WorkflowError(
        400,
        'Enter hospital details, map location and capabilities.',
      );
    const existing = await db.hospital.findFirst({
      where: { staffUserId: user(res).id, synthetic: false },
    });
    if (existing)
      throw new WorkflowError(409, 'Your hospital is already registered.');
    const h = await db.hospital.create({
      data: {
        ...parsed.data,
        staffUserId: user(res).id,
        synthetic: false,
        resources: { create: { total: 0, available: 0 } },
      },
    });
    res.status(201).json({ id: h.id });
  });
  router.post('/incidents/:id/requirements', async (req, res) => {
    only(res, ['COMMAND']);
    const parsed = ClinicalRequirementSchema.safeParse(req.body);
    if (!parsed.success)
      throw new WorkflowError(
        400,
        'Choose urgency 1–3 and a hospital capability.',
      );
    await serial(db, async (tx) => {
      const incident = await tx.emergencyIncident.findUnique({
        where: { id: req.params.id },
      });
      if (!incident || incident.status !== 'REQUESTED')
        throw new WorkflowError(
          409,
          'Only unassigned requests can be changed.',
        );
      await tx.emergencyIncident.update({
        where: { id: incident.id },
        data: parsed.data,
      });
      await record(
        tx,
        incident.id,
        user(res).id,
        incident.status,
        `Coordinator set urgency ${parsed.data.priority} and ${parsed.data.requirement} capability`,
      );
    });
    res.json({ updated: true });
    await publish(req.params.id);
  });
  router.post('/dispatch/preview', async (_req, res) => {
    only(res, ['COMMAND']);
    const snapshot = await problemSnapshot(db, includeSynthetic);
    const solution = await optimizeProblem(snapshot);
    if (plans.size > 100) plans.clear();
    const token = crypto.randomUUID();
    plans.set(`${user(res).id}:${token}`, {
      expires: Date.now() + 60000,
      solution,
      signature: JSON.stringify(snapshot),
    });
    res.json({ token, ...solution });
  });
  router.post('/dispatch/commit', async (req, res) => {
    only(res, ['COMMAND']);
    const token = z.string().uuid().safeParse(req.body.token);
    const key = `${user(res).id}:${token.success ? token.data : ''}`;
    const plan = plans.get(key);
    plans.delete(key);
    if (!plan || plan.expires < Date.now())
      throw new WorkflowError(409, 'This recommendation expired. Recalculate.');
    if (
      plan.signature !==
      JSON.stringify(await problemSnapshot(db, includeSynthetic))
    )
      throw new WorkflowError(
        409,
        'The network changed. Recalculate before assigning.',
      );
    const rows = await commitAllocation(
      db,
      plan.solution.assignments,
      user(res).id,
      includeSynthetic,
    );
    res.json(rows.map(serializeIncident));
    await notify(rows.map((i) => i.id));
  });
  router.get('/maps/config', (_req, res) =>
    res.json({
      tiles: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: 'OpenStreetMap contributors',
      routing: 'OSRM',
      geocoding: 'Nominatim',
    }),
  );
  // Coordinates are shared contracts; retaining this check keeps malformed external inputs out.
  router.post('/maps/validate', (req, res) => {
    const parsed = CoordinatesSchema.safeParse(req.body);
    if (!parsed.success) throw new WorkflowError(400, 'Invalid coordinates.');
    res.json(parsed.data);
  });
  router.use(createCoverageRouter(db));
  router.use(createHandoverRouter(db, publish));
  router.use(createHospitalRouter(db, publish));
  router.use(createConsultationRouter(db, publish));
  router.use(createPlanningRouter(db, includeSynthetic));
  return router;
}
