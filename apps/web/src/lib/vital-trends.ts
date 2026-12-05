import type { z } from 'zod';
import type { VitalReadingSchema } from '@resq/shared';
type Reading = z.infer<typeof VitalReadingSchema>;
export const trendFields = [
  { key: 'spo2', label: 'SpO2', unit: '%' },
  { key: 'heartRate', label: 'Heart rate', unit: 'beats/min' },
  { key: 'respiratoryRate', label: 'Respiratory rate', unit: 'breaths/min' },
  { key: 'temperature', label: 'Temperature', unit: '°C' },
] as const;
export function trendSeries(
  readings: Reading[],
  key: (typeof trendFields)[number]['key'],
) {
  return [...readings]
    .sort(
      (a, b) =>
        Date.parse(a.measuredAt) - Date.parse(b.measuredAt) ||
        Date.parse(a.createdAt) - Date.parse(b.createdAt) ||
        a.id.localeCompare(b.id),
    )
    .map((r) => ({
      id: r.id,
      at: Date.parse(r.measuredAt),
      value: r.values[key] ?? null,
      recordedBy: r.recordedBy,
    }));
}
