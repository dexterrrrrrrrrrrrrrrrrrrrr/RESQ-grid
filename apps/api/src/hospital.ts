import express from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import {
  InviteInputSchema,
  DoctorInputSchema,
  CapacityInputSchema,
  CareInputSchema,
  type PublicUser,
} from '@resq/shared';
import type { createDatabase } from './database.js';
import {
  WorkflowError,
  serial,
  record,
  incidentInclude,
  visibleTo,
} from './emergencies.js';
type Database = ReturnType<typeof createDatabase>;
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
export function createHospitalRouter(
  db: Database,
  publish: (id: string) => Promise<void>,
) {
  const router = express.Router();
  const user = (res: express.Response) => res.locals.user as PublicUser;
  const only = (res: express.Response, role: string) => {
    if (user(res).role !== role)
      throw new WorkflowError(
        403,
        'This action is not available for your role.',
      );
  };
  router.get('/team', async (_req, res) => {
    only(res, 'COMMAND');
    res.json(
      await db.accessInvite.findMany({
        where: { createdBy: user(res).id },
        select: {
          id: true,
          email: true,
          role: true,
          expiresAt: true,
          usedAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    );
  });
  router.post('/team/invite', async (req, res) => {
    only(res, 'COMMAND');
    const data = InviteInputSchema.safeParse(req.body);
    if (!data.success)
      throw new WorkflowError(400, 'Enter the teammate email and workspace.');
    const code = randomBytes(24).toString('base64url');
    const invite = await db.accessInvite.create({
      data: {
        ...data.data,
        tokenHash: hash(code),
        createdBy: user(res).id,
        expiresAt: new Date(Date.now() + 86400000),
      },
      select: { id: true, expiresAt: true },
    });
    res.status(201).json({ ...invite, code });
  });
  router.post('/team/claim', async (req, res) => {
    only(res, 'CITIZEN');
    const code = z.string().trim().min(20).max(100).safeParse(req.body.code);
    if (!code.success)
      throw new WorkflowError(400, 'Enter your invitation code.');
    await serial(db, async (tx) => {
      const invite = await tx.accessInvite.findUnique({
        where: { tokenHash: hash(code.data) },
      });
      if (
        !invite ||
        invite.usedAt ||
        invite.expiresAt.getTime() < Date.now() ||
        invite.email !== user(res).email.toLowerCase()
      )
        throw new WorkflowError(
          403,
          'This invitation is expired, used, or belongs to another email.',
        );
      if (
        (
          await tx.user.updateMany({
            where: { id: user(res).id, role: 'CITIZEN' },
            data: { role: invite.role },
          })
        ).count !== 1
      )
        throw new WorkflowError(
          409,
          'Your access changed. Refresh your account.',
        );
      await tx.accessInvite.update({
        where: { id: invite.id },
        data: { usedAt: new Date() },
      });
      await tx.session.deleteMany({ where: { userId: user(res).id } });
    });
    res.json({ claimed: true, signInRequired: true });
  });
  router.post('/hospital/resources/:id/capacity', async (req, res) => {
    only(res, 'HOSPITAL');
    const input = CapacityInputSchema.safeParse(req.body);
    if (!input.success)
      throw new WorkflowError(400, 'Enter a valid bed total.');
    const row = await serial(db, async (tx) => {
      const r = await tx.hospitalResource.findFirst({
        where: { id: req.params.id, hospital: { staffUserId: user(res).id } },
      });
      if (!r) throw new WorkflowError(404, 'Resource not found.');
      if (
        r.updatedAt.toISOString() !== input.data.expectedUpdatedAt ||
        input.data.total < r.reserved + r.occupied
      )
        throw new WorkflowError(
          409,
          'Capacity changed or the total is below beds already in use. Refresh before updating.',
        );
      return tx.hospitalResource.update({
        where: { id: r.id },
        data: {
          total: input.data.total,
          available: input.data.total - r.reserved - r.occupied,
        },
      });
    });
    res.json(row);
  });
  router.get('/hospital/care', async (_req, res) => {
    only(res, 'HOSPITAL');
    const [doctors, patients] = await Promise.all([
      db.doctor.findMany({
        where: { hospital: { staffUserId: user(res).id } },
        orderBy: { name: 'asc' },
      }),
      db.emergencyIncident.findMany({
        where: {
          reservation: {
            resource: { hospital: { staffUserId: user(res).id } },
          },
        },
        include: {
          patient: { include: { user: true } },
          reservation: true,
          care: true,
        },
        orderBy: { updatedAt: 'desc' },
        take: 100,
      }),
    ]);
    res.json({
      doctors,
      patients: patients.map((i) => ({
        id: i.id,
        name: i.patient.user.name,
        status: i.status,
        reservation: i.reservation!.status,
        care: i.care,
      })),
    });
  });
  router.post('/hospital/doctors', async (req, res) => {
    only(res, 'HOSPITAL');
    const data = DoctorInputSchema.safeParse(req.body);
    if (!data.success)
      throw new WorkflowError(400, 'Enter the doctor name and specialty.');
    const hospital = await db.hospital.findFirst({
      where: { staffUserId: user(res).id, synthetic: false },
    });
    if (!hospital)
      throw new WorkflowError(409, 'Register your hospital first.');
    res.status(201).json(
      await db.doctor.create({
        data: { ...data.data, hospitalId: hospital.id },
      }),
    );
  });
  router.get('/incidents/:id/care', async (req, res) => {
    const i = await db.emergencyIncident.findUnique({
      where: { id: req.params.id },
      include: { ...incidentInclude, care: true },
    });
    if (
      !i ||
      !['AMBULANCE', 'HOSPITAL'].includes(user(res).role) ||
      !visibleTo(i, user(res))
    )
      throw new WorkflowError(404, 'Care record not found.');
    res.json(i.care);
  });
  router.post('/incidents/:id/care', async (req, res) => {
    const input = CareInputSchema.safeParse(req.body);
    if (!input.success)
      throw new WorkflowError(
        400,
        'Check the care notes and doctor selection.',
      );
    const row = await serial(db, async (tx) => {
      const i = await tx.emergencyIncident.findUnique({
        where: { id: req.params.id },
        include: { ...incidentInclude, care: true },
      });
      if (
        !i ||
        !['AMBULANCE', 'HOSPITAL'].includes(user(res).role) ||
        !visibleTo(i, user(res)) ||
        !i.reservation
      )
        throw new WorkflowError(404, 'Care record not found.');
      if (
        i.care?.dischargedAt ||
        ['CANCELLED'].includes(i.status) ||
        (user(res).role === 'AMBULANCE' && i.status === 'COMPLETED')
      )
        throw new WorkflowError(409, 'This handover is closed.');
      if (
        (i.care?.updatedAt.toISOString() ?? null) !==
        input.data.expectedUpdatedAt
      )
        throw new WorkflowError(
          409,
          'The care record changed. Refresh before saving.',
        );
      if (
        user(res).role === 'AMBULANCE' &&
        input.data.doctorId !== (i.care?.doctorId ?? null)
      )
        throw new WorkflowError(
          403,
          'Doctor assignment belongs to the hospital team.',
        );
      if (
        input.data.doctorId &&
        !(await tx.doctor.findFirst({
          where: {
            id: input.data.doctorId,
            hospitalId: i.reservation.resource.hospitalId,
            active: true,
          },
        }))
      )
        throw new WorkflowError(400, 'Choose a doctor from this hospital.');
      const data = {
        handover: input.data.handover,
        doctorId: input.data.doctorId,
      };
      const care = await tx.careRecord.upsert({
        where: { incidentId: i.id },
        create: { incidentId: i.id, ...data },
        update: data,
      });
      await record(
        tx,
        i.id,
        user(res).id,
        i.status,
        'Care handover and doctor assignment updated',
      );
      return care;
    });
    res.json(row);
    void publish(req.params.id).catch(() => {});
  });
  router.post('/hospital/patients/:id/discharge', async (req, res) => {
    only(res, 'HOSPITAL');
    await serial(db, async (tx) => {
      const i = await tx.emergencyIncident.findUnique({
        where: { id: req.params.id },
        include: { ...incidentInclude, care: true },
      });
      if (!i || !visibleTo(i, user(res)))
        throw new WorkflowError(404, 'Patient not found.');
      if (
        i.status !== 'COMPLETED' ||
        i.reservation?.status !== 'ADMITTED' ||
        !i.care?.admittedAt ||
        i.care.dischargedAt
      )
        throw new WorkflowError(409, 'This patient is not currently admitted.');
      await tx.careRecord.update({
        where: { id: i.care.id },
        data: { dischargedAt: new Date() },
      });
      await tx.hospitalReservation.update({
        where: { id: i.reservation.id },
        data: { status: 'DISCHARGED' },
      });
      const released = await tx.hospitalResource.updateMany({
        where: { id: i.reservation.resourceId, occupied: { gt: 0 } },
        data: { occupied: { decrement: 1 }, available: { increment: 1 } },
      });
      if (!released.count)
        throw new WorkflowError(
          409,
          'Bed occupancy changed. No discharge was saved.',
        );
      await record(
        tx,
        i.id,
        user(res).id,
        i.status,
        'Patient discharged; hospital bed released',
      );
    });
    res.json({ discharged: true });
    void publish(req.params.id).catch(() => {});
  });
  return router;
}
