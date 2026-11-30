import { describe, it, expect } from 'vitest';
import { IncidentSchema, type Incident } from '../packages/shared/src/index.js';
import {
  filterRequests,
  responseAlerts,
} from '../apps/web/src/lib/response-review';
const now = Date.parse('2026-11-30T12:00:00Z');
const at = (seconds: number) => new Date(now - seconds * 1000).toISOString();
function incident(data: Partial<Incident> = {}): Incident {
  return IncidentSchema.parse({
    id: 'abc-123',
    description: 'Requested assistance',
    location: 'Central station',
    latitude: 1,
    longitude: 2,
    status: 'REQUESTED',
    createdAt: at(180),
    citizenName: 'Test patient',
    ambulance: null,
    hospital: null,
    history: [],
    ...data,
  });
}
const assigned = () =>
  incident({
    status: 'ASSIGNED',
    ambulance: {
      id: 'crew',
      label: 'CREW-7',
      crewName: 'Test crew',
      locationAt: at(5),
      sharing: true,
    },
    hospital: {
      id: 'hospital',
      name: 'Test hospital',
      confirmation: 'PENDING',
    },
    history: [
      { status: 'ASSIGNED', note: 'Assigned', actor: 'Command', at: at(180) },
    ],
  });
describe('Response review based on scoped incident records', () => {
  it('raises dispatch review at the boundary and removes it after assignment', () => {
    expect(
      responseAlerts([incident({ createdAt: at(119) })], 'COMMAND', now),
    ).toEqual([]);
    expect(
      responseAlerts([incident({ createdAt: at(120) })], 'COMMAND', now)[0]
        .reasons,
    ).toContain('Waiting for dispatch for at least 2 minutes');
    expect(
      responseAlerts([assigned()], 'COMMAND', now)[0].reasons.join(' '),
    ).not.toContain('Waiting for dispatch');
  });
  it('shows only reminders actionable for each team role', () => {
    const i = assigned();
    expect(responseAlerts([i], 'AMBULANCE', now)[0].reasons).toEqual([
      'Crew acceptance pending for at least 2 minutes',
    ]);
    expect(responseAlerts([i], 'HOSPITAL', now)[0].reasons).toEqual([
      'Hospital confirmation pending for at least 2 minutes',
    ]);
    expect(responseAlerts([i], 'CITIZEN', now)).toEqual([]);
  });
  it('does not reset the waiting clock when notes add another history entry', () => {
    const i = assigned();
    i.history.push({
      status: 'ASSIGNED',
      note: 'Notes updated',
      actor: 'Crew',
      at: at(1),
    });
    expect(responseAlerts([i], 'COMMAND', now)[0].reasons).toHaveLength(2);
  });
  it('clears accepted and confirmed reminders but detects paused or stale GPS', () => {
    const i = assigned();
    i.status = 'ACCEPTED';
    i.hospital!.confirmation = 'CONFIRMED';
    expect(responseAlerts([i], 'COMMAND', now)).toEqual([]);
    i.ambulance!.sharing = false;
    expect(responseAlerts([i], 'COMMAND', now)[0].reasons).toEqual([
      'Assigned crew location needs a fresh update',
    ]);
    i.ambulance!.sharing = true;
    i.ambulance!.locationAt = at(121);
    expect(responseAlerts([i], 'AMBULANCE', now)[0].reasons).toHaveLength(1);
  });
  it('omits completed and cancelled responses and orders alerts by recorded priority', () => {
    const items = [
      incident({ id: 'low', priority: 1 }),
      incident({ id: 'high', priority: 3 }),
      incident({ status: 'COMPLETED' }),
      incident({ status: 'CANCELLED' }),
    ];
    expect(
      responseAlerts(items, 'COMMAND', now).map((a) => a.incidentId),
    ).toEqual(['high', 'low']);
  });
  it('combines text and status filters across the loaded records', () => {
    const items = [
      incident(),
      assigned(),
      incident({ id: 'closed', status: 'COMPLETED' }),
    ];
    expect(filterRequests(items, '  CENTRAL  ', 'ACTIVE')).toHaveLength(2);
    expect(filterRequests(items, 'test hospital', 'ASSIGNED')).toHaveLength(1);
    expect(filterRequests(items, 'CREW-7', 'COMPLETED')).toHaveLength(0);
    expect(filterRequests(items, '#ABC-123', 'ALL')).toHaveLength(2);
    expect(filterRequests(items, 'no-such-patient', 'ALL')).toEqual([]);
    expect(filterRequests(items, '', 'ALL')).toHaveLength(3);
  });
});
