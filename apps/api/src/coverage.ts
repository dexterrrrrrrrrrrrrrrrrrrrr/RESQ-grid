import express from 'express';
import {
  CoverageInputSchema,
  CoverageResultSchema,
  type PublicUser,
} from '@resq/shared';
import type { createDatabase } from './database.js';
import { WorkflowError } from './emergencies.js';
import { roadMatrix } from './maps.js';

// One proposed relocation. Other crews retain their current positions.
// Require a strict increase in observed demand covered; ties favor the shorter relocation.
export function recommendPost(
  current: (number | null)[][],
  posts: (number | null)[][],
  travel: (number | null)[][],
  limit: number,
) {
  const covered = (rows: (number | null)[][]) =>
    Array.from({ length: rows[0]?.length ?? 0 }, (_, d) =>
      rows.some((r) => r[d] !== null && r[d] <= limit),
    ).filter(Boolean).length;
  const baseline = covered(current);
  let best: {
    crew: number;
    post: number;
    covered: number;
    travel: number;
  } | null = null;
  for (let c = 0; c < current.length; c++)
    for (let p = 0; p < posts.length; p++) {
      const seconds = travel[c]?.[p];
      if (seconds === null || seconds === undefined || seconds > 1800) continue;
      const score = covered(current.map((r, i) => (i === c ? posts[p] : r)));
      if (
        score > baseline &&
        (!best ||
          score > best.covered ||
          (score === best.covered && seconds < best.travel))
      )
        best = { crew: c, post: p, covered: score, travel: seconds };
    }
  return { baseline, best };
}
export function createCoverageRouter(db: ReturnType<typeof createDatabase>) {
  const router = express.Router();
  router.post('/coverage', async (req, res) => {
    const user = res.locals.user as PublicUser;
    if (user.role !== 'COMMAND')
      throw new WorkflowError(
        403,
        'Coverage planning belongs to the command team.',
      );
    const input = CoverageInputSchema.safeParse(req.body);
    if (!input.success)
      throw new WorkflowError(
        400,
        'Choose a response window between 5 and 30 minutes.',
      );
    const now = Date.now();
    const [demand, crews, posts, pending] = await Promise.all([
      db.emergencyIncident.findMany({
        where: {
          createdAt: { gte: new Date(now - 7 * 86400000) },
          status: { notIn: ['REQUESTED', 'CANCELLED'] },
          patient: { user: { synthetic: false } },
        },
        select: { latitude: true, longitude: true },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      db.ambulance.findMany({
        where: {
          synthetic: false,
          status: 'AVAILABLE',
          sharing: true,
          locationAt: { gte: new Date(now - 120000) },
          crew: { role: 'AMBULANCE', synthetic: false },
        },
        orderBy: { id: 'asc' },
        take: 10,
      }),
      db.hospital.findMany({
        where: {
          synthetic: false,
          staff: { role: 'HOSPITAL', synthetic: false },
        },
        orderBy: { id: 'asc' },
        take: 10,
      }),
      db.emergencyIncident.count({
        where: { status: 'REQUESTED', patient: { user: { synthetic: false } } },
      }),
    ]);
    const warnings = [
      'Based on up to 20 recent non-cancelled assigned requests in 7 days, 10 idle crews and 10 registered hospital posts. This is observed demand, not a forecast.',
      'OSRM road estimates exclude live traffic. Verify staging permission with the hospital. No crew is moved automatically.',
    ];
    if (pending)
      warnings.push(
        `${pending} requests await dispatch. Resolve these before relocating idle crews.`,
      );
    if (!demand.length)
      warnings.push(
        'No recent assigned requests are available for coverage analysis.',
      );
    if (!crews.length)
      warnings.push(
        'No idle crews are sharing GPS updated within two minutes.',
      );
    if (!posts.length)
      warnings.push(
        'Register a staffed hospital before planning a staging post.',
      );
    const result = {
      calculated: false,
      generatedAt: new Date(now).toISOString(),
      sampleSize: demand.length,
      crewCount: crews.length,
      postCount: posts.length,
      responseMinutes: input.data.responseMinutes,
      baselinePercent: 0,
      proposedPercent: 0,
      warnings,
      moves: [] as {
        ambulanceId: string;
        label: string;
        hospitalId: string;
        hospital: string;
        latitude: number;
        longitude: number;
        travelMinutes: number;
      }[],
    };
    if (demand.length && crews.length && posts.length && !pending) {
      const sources = [...crews, ...posts];
      const matrix = await roadMatrix(
        [...sources, ...demand],
        sources.map((_, i) => i),
        [
          ...demand.map((_, i) => sources.length + i),
          ...posts.map((_, i) => crews.length + i),
        ],
      );
      const current = matrix
        .slice(0, crews.length)
        .map((r) => r.slice(0, demand.length));
      const postTimes = matrix
        .slice(crews.length)
        .map((r) => r.slice(0, demand.length));
      const travel = matrix
        .slice(0, crews.length)
        .map((r) => r.slice(demand.length));
      const { baseline, best } = recommendPost(
        current,
        postTimes,
        travel,
        input.data.responseMinutes * 60,
      );
      result.calculated = true;
      result.baselinePercent = Math.round((baseline / demand.length) * 100);
      result.proposedPercent = Math.round(
        ((best?.covered ?? baseline) / demand.length) * 100,
      );
      if (best) {
        const a = crews[best.crew],
          p = posts[best.post];
        result.moves.push({
          ambulanceId: a.id,
          label: a.label,
          hospitalId: p.id,
          hospital: p.name,
          latitude: p.latitude,
          longitude: p.longitude,
          travelMinutes: Math.ceil(best.travel / 60),
        });
      } else
        warnings.push(
          'No single move to a registered hospital improves coverage within this response window.',
        );
    }
    res.json(CoverageResultSchema.parse(result));
  });
  return router;
}
