import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { escalationReasons } from '../apps/api/src/response-escalations';
import { trendSeries } from '../apps/web/src/lib/vital-trends';
import { VitalTrends } from '../apps/web/src/components/VitalTrends';
const now = Date.parse('2026-12-05T10:00:00Z');
function row() {
  return {
    id: 'incident',
    status: 'ASSIGNED',
    createdAt: new Date(now - 600000),
    assignment: {
      id: 'assignment',
      createdAt: new Date(now - 180000),
      releasedAt: null,
      ambulance: { sharing: true, locationAt: new Date(now) },
    },
    reservation: {
      id: 'reservation',
      createdAt: new Date(now - 180000),
      status: 'PENDING',
    },
  } as unknown as Parameters<typeof escalationReasons>[0];
}
describe('response escalation boundaries', () => {
  it('uses assignment and reservation clocks, unaffected by unrelated history updates', () => {
    const r = row();
    expect(escalationReasons(r, now).map((a) => a.kind)).toEqual([
      'CREW_WAIT',
      'HOSPITAL_WAIT',
    ]);
    r.assignment!.createdAt = new Date(now - 10000);
    expect(escalationReasons(r, now).map((a) => a.kind)).toEqual([
      'HOSPITAL_WAIT',
    ]);
  });
  it('does not alert before a dispatch delay reaches two minutes', () => {
    const r = row();
    r.status = 'REQUESTED';
    r.assignment = null;
    r.reservation = null;
    r.createdAt = new Date(now - 119999);
    expect(escalationReasons(r, now)).toEqual([]);
    expect(escalationReasons(r, now + 1)[0].kind).toBe('DISPATCH_WAIT');
  });
  it('changes the occurrence when an assignment is replaced or a new stale fix appears', () => {
    const r = row();
    r.assignment!.ambulance.locationAt = new Date(now - 180000);
    const old = escalationReasons(r, now);
    r.assignment!.id = 'replacement';
    r.assignment!.ambulance.locationAt = new Date(now - 150000);
    const next = escalationReasons(r, now);
    expect(next.find((a) => a.kind === 'CREW_GPS')!.occurrence).not.toBe(
      old.find((a) => a.kind === 'CREW_GPS')!.occurrence,
    );
  });
  it('drops acceptance alerts after acceptance and GPS alerts after hospital arrival', () => {
    const r = row();
    r.status = 'ACCEPTED';
    r.assignment!.ambulance.sharing = false;
    expect(escalationReasons(r, now).map((a) => a.kind)).toEqual([
      'HOSPITAL_WAIT',
      'CREW_GPS',
    ]);
    r.status = 'ARRIVED';
    expect(escalationReasons(r, now).map((a) => a.kind)).toEqual([
      'HOSPITAL_WAIT',
    ]);
  });
  it('has no alerts for closed responses', () => {
    for (const status of ['COMPLETED', 'CANCELLED'] as const) {
      const r = row();
      r.status = status;
      expect(escalationReasons(r, now)).toEqual([]);
    }
  });
});
const reading = (
  id: string,
  seconds: number,
  values: { spo2?: number; temperature?: number },
) => ({
  id,
  measuredAt: new Date(now + seconds * 1000).toISOString(),
  createdAt: new Date(now + seconds * 1000).toISOString(),
  recordedBy: 'QA crew',
  source: 'CREW_MANUAL' as const,
  values,
  fhirSyncedAt: null,
});
describe('measured vital trends', () => {
  it('orders by measurement time, retains real zero and missing-value gaps without mutating input', () => {
    const readings = [
      reading('late', 20, { spo2: 98 }),
      reading('first', 0, { spo2: 0 }),
      reading('missing', 10, { temperature: 36.7 }),
    ];
    expect(trendSeries(readings, 'spo2').map((p) => p.value)).toEqual([
      0,
      null,
      98,
    ]);
    expect(readings[0].id).toBe('late');
  });
  it('renders no connecting line across a missing reading and includes accessible measured values', () => {
    const html = renderToStaticMarkup(
      createElement(VitalTrends, {
        readings: [
          reading('a', 0, { spo2: 97 }),
          reading('gap', 10, { temperature: 36.7 }),
          reading('b', 20, { spo2: 98 }),
        ],
      }),
    );
    expect(html).toContain('aria-label="Patient vitals trends"');
    expect(html).toContain('View SpO2 measurements');
    expect(html).toContain('Not measured');
    expect(html).not.toContain('NaN');
    expect(html.match(/<path d="M[^"]* M[^"]*"/)).not.toBeNull();
  });
  it('handles a single measurement timestamp without invalid coordinates and hides empty history', () => {
    const html = renderToStaticMarkup(
      createElement(VitalTrends, { readings: [reading('a', 0, { spo2: 97 })] }),
    );
    expect(html).not.toContain('NaN');
    expect(html).toContain('cx="175"');
    expect(
      renderToStaticMarkup(createElement(VitalTrends, { readings: [] })),
    ).toBe('');
  });
});
