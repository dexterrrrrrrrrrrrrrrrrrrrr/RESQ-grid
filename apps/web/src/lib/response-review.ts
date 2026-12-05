import type { EmergencyStatus, Incident, Role } from '@resq/shared';
export type RequestFilter = 'ALL' | 'ACTIVE' | EmergencyStatus;
export const reviewAfterMs = 120000;
const terminal = (i: Incident) => ['COMPLETED', 'CANCELLED'].includes(i.status);
export function filterRequests(
  incidents: Incident[],
  query: string,
  status: RequestFilter,
) {
  const term = query.trim().toLowerCase().replace(/^#/, '');
  return incidents.filter(
    (i) =>
      (status === 'ALL' ||
        (status === 'ACTIVE' ? !terminal(i) : i.status === status)) &&
      (!term ||
        [
          i.id,
          i.description,
          i.location,
          i.citizenName,
          i.ambulance?.label,
          i.hospital?.name,
        ].some((value) => value?.toLowerCase().includes(term))),
  );
}
export function responseAlerts(incidents: Incident[], role: Role, now: number) {
  if (role === 'CITIZEN') return [];
  return incidents
    .filter((i) => !terminal(i))
    .flatMap((i) => {
      const reasons: string[] = [];
      const assignedAt = i.history
        .filter((h) => h.status === 'ASSIGNED')
        .reduce(
          (earliest, h) => Math.min(earliest, Date.parse(h.at)),
          Infinity,
        );
      const assignedWait = Number.isFinite(assignedAt)
        ? now - assignedAt
        : now - Date.parse(i.createdAt);
      if (
        role === 'COMMAND' &&
        i.status === 'REQUESTED' &&
        now - Date.parse(i.createdAt) >= reviewAfterMs
      )
        reasons.push('Waiting for dispatch for at least 2 minutes');
      if (
        ['COMMAND', 'AMBULANCE'].includes(role) &&
        i.status === 'ASSIGNED' &&
        assignedWait >= reviewAfterMs
      )
        reasons.push('Crew acceptance pending for at least 2 minutes');
      if (
        ['COMMAND', 'HOSPITAL'].includes(role) &&
        i.hospital?.confirmation === 'PENDING' &&
        assignedWait >= reviewAfterMs
      )
        reasons.push('Hospital confirmation pending for at least 2 minutes');
      if (
        ['COMMAND', 'AMBULANCE'].includes(role) &&
        i.ambulance &&
        (!i.ambulance.sharing ||
          !i.ambulance.locationAt ||
          now - Date.parse(i.ambulance.locationAt) > reviewAfterMs)
      )
        reasons.push('Assigned crew location needs a fresh update');
      return reasons.length
        ? [{ incidentId: i.id, reasons, priority: i.priority }]
        : [];
    })
    .sort(
      (a, b) =>
        b.priority - a.priority || a.incidentId.localeCompare(b.incidentId),
    );
}
