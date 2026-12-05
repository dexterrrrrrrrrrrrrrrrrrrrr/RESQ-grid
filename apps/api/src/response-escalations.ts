import type { Prisma } from './generated/prisma/client.js';
import type { incidentInclude } from './emergencies.js';
type Row = Prisma.EmergencyIncidentGetPayload<{
  include: typeof incidentInclude;
}>;
export function escalationReasons(row: Row, now: number) {
  const alerts: {
    kind: string;
    occurrence: string;
    reason: string;
    since: string;
  }[] = [];
  if (['COMPLETED', 'CANCELLED'].includes(row.status)) return alerts;
  const add = (kind: string, reason: string, at: Date, identity: string) =>
    alerts.push({
      kind,
      reason,
      since: at.toISOString(),
      occurrence: `${identity}:${at.toISOString()}`,
    });
  if (row.status === 'REQUESTED' && now - row.createdAt.getTime() >= 120000)
    add(
      'DISPATCH_WAIT',
      'Dispatch pending for at least 2 minutes',
      row.createdAt,
      row.id,
    );
  if (
    row.status === 'ASSIGNED' &&
    row.assignment &&
    now - row.assignment.createdAt.getTime() >= 120000
  )
    add(
      'CREW_WAIT',
      'Crew acceptance pending for at least 2 minutes',
      row.assignment.createdAt,
      row.assignment.id,
    );
  if (
    row.reservation?.status === 'PENDING' &&
    now - row.reservation.createdAt.getTime() >= 120000
  )
    add(
      'HOSPITAL_WAIT',
      'Hospital confirmation pending for at least 2 minutes',
      row.reservation.createdAt,
      row.reservation.id,
    );
  if (
    row.assignment &&
    !row.assignment.releasedAt &&
    !['ARRIVED'].includes(row.status)
  ) {
    const a = row.assignment.ambulance;
    if (
      !a.sharing ||
      !a.locationAt ||
      now - a.locationAt.getTime() > 120000 ||
      a.locationAt.getTime() > now + 60000
    )
      add(
        'CREW_GPS',
        'Assigned crew GPS is missing, paused or stale',
        a.locationAt ?? row.assignment.createdAt,
        `${row.assignment.id}:${a.sharing ? 'on' : 'off'}`,
      );
  }
  return alerts;
}
