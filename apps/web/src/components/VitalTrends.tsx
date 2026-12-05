import type { z } from 'zod';
import type { VitalReadingSchema } from '@resq/shared';
import { trendFields, trendSeries } from '../lib/vital-trends';
type Reading = z.infer<typeof VitalReadingSchema>;
export function VitalTrends({ readings }: { readings: Reading[] }) {
  if (!readings.length) return null;
  return (
    <section aria-label="Patient vitals trends">
      <h4>Measured vitals over time</h4>
      <p>
        Up to 50 latest reading sets. Each chart uses its own vertical scale.
        Gaps mean a vital was not measured in that set. Points are measurements,
        not a forecast or diagnosis.
      </p>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns:
            'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
          gap: '1rem',
        }}
      >
        {trendFields.map((field) => {
          const series = trendSeries(readings, field.key),
            present = series.filter((p) => p.value !== null);
          if (!present.length)
            return (
              <article key={field.key}>
                <h5>{field.label}</h5>
                <p>No measurements recorded.</p>
              </article>
            );
          const values = present.map((p) => p.value!),
            lo = Math.min(...values),
            hi = Math.max(...values),
            pad = Math.max(
              (hi - lo) * 0.15,
              field.key === 'temperature' ? 0.5 : 1,
            ),
            min = lo - pad,
            max = hi + pad;
          const start = series[0].at,
            end = series[series.length - 1].at;
          const x = (at: number) =>
            end === start ? 175 : 45 + ((at - start) / (end - start)) * 260;
          const y = (v: number) => 120 - ((v - min) / (max - min)) * 95;
          let path = '';
          let connected = false;
          for (const p of series) {
            if (p.value === null) {
              connected = false;
              continue;
            }
            path += `${connected ? 'L' : 'M'}${x(p.at).toFixed(2)},${y(p.value).toFixed(2)} `;
            connected = true;
          }
          const label = `${field.label} in ${field.unit}; ${present.length} measured values`;
          return (
            <article key={field.key}>
              <h5>
                {field.label} ({field.unit})
              </h5>
              <svg
                viewBox="0 0 350 165"
                role="img"
                aria-label={label}
                style={{ width: '100%', height: 'auto', display: 'block' }}
              >
                <title>{label}</title>
                <line x1="45" y1="20" x2="45" y2="125" stroke="currentColor" />
                <line
                  x1="45"
                  y1="125"
                  x2="310"
                  y2="125"
                  stroke="currentColor"
                />
                <text
                  x="40"
                  y="28"
                  textAnchor="end"
                  fontSize="11"
                  fill="currentColor"
                >
                  {max.toFixed(1)}
                </text>
                <text
                  x="40"
                  y="122"
                  textAnchor="end"
                  fontSize="11"
                  fill="currentColor"
                >
                  {min.toFixed(1)}
                </text>
                <path
                  d={path}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                />
                {present.map((p) => (
                  <circle
                    key={p.id}
                    cx={x(p.at)}
                    cy={y(p.value!)}
                    r="4"
                    fill="currentColor"
                  >
                    <title>
                      {new Date(p.at).toLocaleString()}: {p.value} {field.unit}{' '}
                      · {p.recordedBy}
                    </title>
                  </circle>
                ))}
                <text x="45" y="148" fontSize="11" fill="currentColor">
                  {new Date(start).toLocaleTimeString()}
                </text>
                <text
                  x="310"
                  y="163"
                  textAnchor="end"
                  fontSize="11"
                  fill="currentColor"
                >
                  {new Date(end).toLocaleTimeString()}
                </text>
              </svg>
              <details>
                <summary>View {field.label} measurements</summary>
                <ul>
                  {series.map((p) => (
                    <li key={p.id}>
                      {new Date(p.at).toLocaleString()} ·{' '}
                      {p.value === null
                        ? 'Not measured'
                        : `${p.value} ${field.unit}`}{' '}
                      · {p.recordedBy}
                    </li>
                  ))}
                </ul>
              </details>
            </article>
          );
        })}
      </div>
    </section>
  );
}
