import express from 'express';
import { PlanningInputSchema } from '@resq/shared';
import type { createDatabase } from './database.js';
import { WorkflowError } from './emergencies.js';
import { problemSnapshot, optimizeProblem } from './live.js';
export function createPlanningRouter(
  db: ReturnType<typeof createDatabase>,
  includeSynthetic = false,
) {
  const router = express.Router();
  router.use('/planning', (_req, res, next) => {
    if (res.locals.user.role !== 'COMMAND')
      throw new WorkflowError(
        403,
        'Planning is restricted to the command team.',
      );
    next();
  });
  router.get('/planning', async (_req, res) =>
    res.json(
      await db.planningRun.findMany({
        where: { actorId: res.locals.user.id },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
    ),
  );
  router.post('/planning', async (req, res) => {
    const parsed = PlanningInputSchema.safeParse(req.body);
    if (!parsed.success)
      throw new WorkflowError(
        400,
        'Enter a scenario name, center, radius and 1–20 planned requests.',
      );
    const input = parsed.data;
    const snapshot = await problemSnapshot(db, includeSynthetic);
    let seed = input.seed;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const demands = Array.from({ length: input.count }, (_, i) => {
      const radius = input.radius * Math.sqrt(random());
      const angle = random() * 2 * Math.PI;
      return {
        id: `scenario-${i + 1}`,
        latitude: Math.max(
          -89.9,
          Math.min(89.9, input.latitude + (radius * Math.cos(angle)) / 111.32),
        ),
        longitude:
          ((input.longitude +
            (radius * Math.sin(angle)) /
              (111.32 *
                Math.max(0.01, Math.cos((input.latitude * Math.PI) / 180))) +
            540) %
            360) -
          180,
        priority: 1 + Math.floor(random() * 3),
        requirement: 'GENERAL',
      };
    });
    const problem = {
      ...snapshot,
      incidents: demands,
      hospitals: snapshot.hospitals.filter(
        (h) => !input.closedResources.includes(h.id),
      ),
    };
    const solution = await optimizeProblem(problem);
    const data = JSON.parse(
      JSON.stringify({
        kind: 'hypothetical',
        input,
        networkAt: new Date().toISOString(),
        problem,
        solution,
      }),
    );
    const run = await db.planningRun.create({
      data: { actorId: res.locals.user.id, name: input.name, data },
    });
    res.status(201).json(run);
  });
  return router;
}
