import 'dotenv/config';
import assert from 'node:assert/strict';
import { searchPlaces, roadRoute } from '../apps/api/src/maps.js';
const places = await searchPlaces('Bengaluru railway station');
assert(
  Array.isArray(places) && places.length > 0,
  'Geocoding returned no places',
);
const route = (await roadRoute([
  { latitude: 12.9716, longitude: 77.5946 },
  { latitude: 12.9784, longitude: 77.6408 },
])) as { distance: number; duration: number; coordinates: number[][] };
assert(
  route.distance > 0 && route.duration > 0 && route.coordinates.length > 2,
);
const tile = await fetch('https://tile.openstreetmap.org/0/0/0.png', {
  headers: {
    'User-Agent':
      'RESQGrid/2.0 (+https://github.com/dexterrrrrrrrrrrrrrrrrrrrr/RESQ-grid)',
  },
  signal: AbortSignal.timeout(10000),
});
assert.equal(tile.status, 200);
assert(tile.headers.get('content-type')?.includes('image'));
console.log(
  `PASS: live Nominatim search, OpenStreetMap tiles, OSRM road geometry (${route.coordinates.length} points, ${Math.round(route.distance)} m). No fixed responses used.`,
);
