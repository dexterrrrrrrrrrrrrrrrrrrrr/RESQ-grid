import { z } from 'zod';
import { RouteSchema } from '@resq/shared';
import { WorkflowError } from './emergencies.js';
const cache = new Map<string, { expires: number; data: unknown }>();
let nextSearch = 0;
const headers = {
  'User-Agent':
    'RESQGrid/2.0 (+https://github.com/dexterrrrrrrrrrrrrrrrrrrrr/RESQ-grid)',
  Accept: 'application/json',
};
export async function searchPlaces(query: string) {
  const key = `search:${query.toLowerCase()}`;
  const prior = cache.get(key);
  if (prior && prior.expires > Date.now()) return prior.data;
  if (Date.now() < nextSearch)
    throw new WorkflowError(
      429,
      'Address search is busy. Please wait a second.',
    );
  nextSearch = Date.now() + 1100;
  const url = new URL(
    '/search',
    process.env.GEOCODING_URL ?? 'https://nominatim.openstreetmap.org',
  );
  url.search = new URLSearchParams({
    q: query,
    format: 'jsonv2',
    limit: '5',
  }).toString();
  try {
    const response = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error('Search unavailable');
    const rows = z
      .array(
        z.object({
          place_id: z.number(),
          lat: z.string(),
          lon: z.string(),
          display_name: z.string(),
        }),
      )
      .parse(await response.json());
    const data = rows.map((r) => ({
      id: String(r.place_id),
      latitude: Number(r.lat),
      longitude: Number(r.lon),
      name: r.display_name,
    }));
    if (cache.size > 200) cache.delete(cache.keys().next().value!);
    cache.set(key, { expires: Date.now() + 86400000, data });
    return data;
  } catch {
    throw new WorkflowError(
      503,
      'Address search is unavailable. Use GPS or select a point on the map.',
    );
  }
}
export async function roadRoute(
  points: { latitude: number; longitude: number }[],
) {
  const coordinates = points
    .map((p) => `${p.longitude},${p.latitude}`)
    .join(';');
  const key = `route:${coordinates}`;
  const prior = cache.get(key);
  if (prior && prior.expires > Date.now()) return prior.data;
  try {
    const base = (
      process.env.ROUTING_URL ?? 'https://router.project-osrm.org'
    ).replace(/\/$/, '');
    const response = await fetch(
      `${base}/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=false`,
      { headers, signal: AbortSignal.timeout(8000) },
    );
    if (!response.ok) throw new Error('Routing unavailable');
    const data = z
      .object({
        code: z.literal('Ok'),
        routes: z
          .array(
            z.object({
              distance: z.number(),
              duration: z.number(),
              geometry: z.object({
                coordinates: z.array(z.tuple([z.number(), z.number()])),
              }),
            }),
          )
          .min(1),
      })
      .parse(await response.json());
    const result = RouteSchema.parse({
      ...data.routes[0],
      coordinates: data.routes[0].geometry.coordinates,
      source: 'OSRM',
    });
    cache.set(key, { expires: Date.now() + 60000, data: result });
    return result;
  } catch {
    throw new WorkflowError(
      503,
      'Road routing is unavailable. Locations remain visible; no travel estimate is available.',
    );
  }
}

// Road times are OSRM estimates, without live traffic or emergency driving privileges.
export async function roadMatrix(
  points: { latitude: number; longitude: number }[],
  sources: number[],
  destinations: number[],
): Promise<(number | null)[][]> {
  const coordinates = points
    .map((p) => `${p.longitude},${p.latitude}`)
    .join(';');
  const base = (
    process.env.ROUTING_URL ?? 'https://router.project-osrm.org'
  ).replace(/\/$/, '');
  const key = `table:${coordinates}:${sources}:${destinations}`;
  const prior = cache.get(key);
  if (prior && prior.expires > Date.now())
    return prior.data as (number | null)[][];
  try {
    const response = await fetch(
      `${base}/table/v1/driving/${coordinates}?sources=${sources.join(';')}&destinations=${destinations.join(';')}&annotations=duration`,
      { headers, signal: AbortSignal.timeout(10000) },
    );
    if (!response.ok) throw new Error();
    const data = z
      .object({
        code: z.literal('Ok'),
        durations: z.array(z.array(z.number().nonnegative().nullable())),
      })
      .parse(await response.json());
    if (
      data.durations.length !== sources.length ||
      data.durations.some((r) => r.length !== destinations.length)
    )
      throw new Error();
    if (cache.size > 200) cache.delete(cache.keys().next().value!);
    cache.set(key, { expires: Date.now() + 60000, data: data.durations });
    return data.durations;
  } catch {
    throw new WorkflowError(
      503,
      'Road-time coverage is unavailable. Try again when routing is reachable.',
    );
  }
}
