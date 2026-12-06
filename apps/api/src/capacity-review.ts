import express from 'express';
import {
  CapacityReviewRequestSchema,
  CapacityReviewDecisionSchema,
  CapacityReviewRowSchema,
  type PublicUser,
} from '@resq/shared';
import type { createDatabase } from './database.js';
import {
  distance,
  incidentInclude,
  record,
  serial,
  visibleTo,
  WorkflowError,
} from './emergencies.js';
type Database = ReturnType<typeof createDatabase>;
const closed = (status: string) => ['COMPLETED', 'CANCELLED'].includes(status);
// Review is advisory: neither endpoint changes reservation ownership or bed counts.
export function createCapacityReviewRouter(
  db: Database,
  publish: (id: string) => Promise<void>,
  includeSynthetic: boolean,
) {
  const router = express.Router();
  const serialize = (row: { createdAt: Date; reviewedAt: Date | null }) =>
    CapacityReviewRowSchema.parse({
      ...row,
      createdAt: row.createdAt.toISOString(),
      reviewedAt: row.reviewedAt?.toISOString() ?? null,
    });
  async function access(id: string, user: PublicUser) {
    const row = await db.emergencyIncident.findUnique({
      where: { id },
      include: incidentInclude,
    });
    if (
      !row?.reservation ||
      !['HOSPITAL', 'COMMAND', 'AMBULANCE'].includes(user.role) ||
      !visibleTo(row, user)
    )
      throw new WorkflowError(404, 'Capacity review not found.');
    return row;
  }
  async function alternatives(
    row: Awaited<ReturnType<typeof access>>,
    requirement: string,
  ) {
    const point =
      row.assignment &&
      row.assignment.ambulance.sharing &&
      row.assignment.ambulance.locationAt &&
      Date.now() - row.assignment.ambulance.locationAt.getTime() <= 120000 &&
      row.assignment.ambulance.locationAt.getTime() <= Date.now()
        ? row.assignment.ambulance
        : row;
    const beds = await db.hospitalResource.findMany({
      where: {
        type: 'GENERAL_BED',
        available: { gt: 0 },
        hospitalId: { not: row.reservation!.resource.hospitalId },
        hospital: {
          staff: { role: 'HOSPITAL' },
          specialties: { has: requirement },
          ...(includeSynthetic ? {} : { synthetic: false }),
        },
      },
      include: { hospital: true },
    });
    return beds
      .map((b) => ({
        resourceId: b.id,
        hospitalName: b.hospital.name,
        available: b.available,
        distanceKm: distance(point, b.hospital),
        reportedAt: b.updatedAt.toISOString(),
      }))
      .filter((b) => b.distanceKm <= 50)
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, 10);
  }
  router.get('/capacity-reviews', async (_req, res) => {
    if (res.locals.user.role !== 'COMMAND')
      throw new WorkflowError(
        403,
        'Only command staff can open the review queue.',
      );
    const rows = await db.capacityReview.findMany({
      where: {
        status: 'PENDING',
        incident: {
          status: { notIn: ['COMPLETED', 'CANCELLED'] },
          ...(includeSynthetic
            ? {}
            : { patient: { user: { synthetic: false } } }),
        },
      },
      orderBy: { createdAt: 'asc' },
      take: 101,
    });
    res.json({
      reviews: rows.slice(0, 100).map(serialize),
      limited: rows.length > 100,
    });
  });
  router.get('/incidents/:id/capacity-review', async (req, res) => {
    const user: PublicUser = res.locals.user,
      row = await access(req.params.id, user);
    const reviews = await db.capacityReview.findMany({
      where: { incidentId: row.id },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    const pending = reviews.find((r) => r.status === 'PENDING');
    res.json({
      canRequest: user.role === 'HOSPITAL' && !closed(row.status) && !pending,
      canReview:
        user.role === 'COMMAND' &&
        !closed(row.status) &&
        !!pending &&
        pending.requestedBy !== user.id,
      checkedAt: new Date().toISOString(),
      reviews: reviews.map(serialize),
      alternatives:
        pending && !closed(row.status)
          ? await alternatives(row, pending.requirement)
          : [],
    });
  });
  router.post('/incidents/:id/capacity-review', async (req, res) => {
    const user: PublicUser = res.locals.user;
    if (user.role !== 'HOSPITAL')
      throw new WorkflowError(
        403,
        'Only the receiving hospital can request a capacity review.',
      );
    const parsed = CapacityReviewRequestSchema.safeParse(req.body);
    if (!parsed.success)
      throw new WorkflowError(
        400,
        'Select a specialty and describe the capacity conflict (10–1000 characters).',
      );
    const input = parsed.data;
    const id = await serial(db, async (tx) => {
      const row = await tx.emergencyIncident.findUnique({
        where: { id: req.params.id },
        include: incidentInclude,
      });
      if (!row?.reservation || !visibleTo(row, user))
        throw new WorkflowError(404, 'Receiving response not found.');
      const old = await tx.capacityReview.findUnique({
        where: { clientKey: input.clientKey },
      });
      if (old) {
        if (
          old.incidentId !== row.id ||
          old.requestedBy !== user.id ||
          old.reason !== input.reason ||
          old.requirement !== input.requirement
        )
          throw new WorkflowError(
            409,
            'Request key already used for a different review.',
          );
        return old.id;
      }
      if (closed(row.status))
        throw new WorkflowError(
          409,
          'Closed responses cannot request a review.',
        );
      if (
        await tx.capacityReview.findFirst({
          where: { incidentId: row.id, status: 'PENDING' },
        })
      )
        throw new WorkflowError(
          409,
          'A review is already waiting for Command.',
        );
      const saved = await tx.capacityReview.create({
        data: {
          ...input,
          incidentId: row.id,
          requestedBy: user.id,
          requesterName: user.name,
        },
      });
      await record(
        tx,
        row.id,
        user.id,
        row.status,
        'Hospital requested independent capacity review for a competing arrival; existing bed reservation retained',
      );
      return saved.id;
    });
    await publish(req.params.id).catch(() => {});
    res.json({ id });
  });
  router.post('/incidents/:id/capacity-review/decision', async (req, res) => {
    const user: PublicUser = res.locals.user;
    if (user.role !== 'COMMAND')
      throw new WorkflowError(
        403,
        'An independent Command reviewer must record the plan.',
      );
    const parsed = CapacityReviewDecisionSchema.safeParse(req.body);
    if (!parsed.success)
      throw new WorkflowError(
        400,
        'Check the review, opinion, alternative and coordination confirmation.',
      );
    const input = parsed.data;
    const incident = await access(req.params.id, user);
    // Recheck the candidate inside the same transaction as the decision. This is not a booking.
    await serial(db, async (tx) => {
      const row = await tx.emergencyIncident.findUniqueOrThrow({
        where: { id: incident.id },
        include: incidentInclude,
      });
      const review = await tx.capacityReview.findUnique({
        where: { id: input.reviewId },
      });
      if (
        !row.reservation ||
        closed(row.status) ||
        !review ||
        review.incidentId !== row.id ||
        review.status !== 'PENDING' ||
        review.version !== input.version
      )
        throw new WorkflowError(
          409,
          'The response or review changed. Reload before deciding.',
        );
      if (review.requestedBy === user.id)
        throw new WorkflowError(
          403,
          'A different staff member must review this request.',
        );
      let alternativeName: string | null = null;
      if (input.alternativeResourceId) {
        const bed = await tx.hospitalResource.findUnique({
          where: { id: input.alternativeResourceId },
          include: { hospital: { include: { staff: true } } },
        });
        const point =
          row.assignment &&
          row.assignment.ambulance.sharing &&
          row.assignment.ambulance.locationAt &&
          Date.now() - row.assignment.ambulance.locationAt.getTime() <=
            120000 &&
          row.assignment.ambulance.locationAt.getTime() <= Date.now()
            ? row.assignment.ambulance
            : row;
        if (
          !bed ||
          bed.type !== 'GENERAL_BED' ||
          bed.available < 1 ||
          bed.hospitalId === row.reservation.resource.hospitalId ||
          bed.hospital.staff.role !== 'HOSPITAL' ||
          (!includeSynthetic && bed.hospital.synthetic) ||
          !bed.hospital.specialties.includes(review.requirement) ||
          distance(point, bed.hospital) > 50
        )
          throw new WorkflowError(
            409,
            'The alternative is no longer eligible. Refresh hospital options.',
          );
        alternativeName = bed.hospital.name;
      }
      await tx.capacityReview.update({
        where: { id: review.id },
        data: {
          status: input.status,
          opinion: input.opinion,
          alternativeResourceId: input.alternativeResourceId,
          alternativeName,
          reviewedBy: user.id,
          reviewerName: user.name,
          reviewedAt: new Date(),
          version: { increment: 1 },
        },
      });
      await record(
        tx,
        row.id,
        user.id,
        row.status,
        `Independent capacity review: ${input.status === 'KEEP_RESERVATION' ? 'retain current reservation and coordinate competing arrival' : `seek ${alternativeName} for the competing arrival; receiving acceptance still required`}. Existing reservation retained; no bed transfer performed.`,
      );
    });
    await publish(req.params.id).catch(() => {});
    res.json({ reviewed: true });
  });
  return router;
}
