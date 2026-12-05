import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { HealthSchema, ReadinessSchema } from '@resq/shared';
export interface Dependencies {
  checkDatabase: () => Promise<void>;
  checkIntelligence: () => Promise<void>;
}
export function createApp(
  deps: Dependencies,
  webOrigin = 'http://localhost:5173',
) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: webOrigin }));
  app.use(express.json({ limit: '16kb' }));
  app.get('/health', (_req, res) => {
    res.json(HealthSchema.parse({ service: 'api', status: 'ok', phase: 0 }));
  });
  app.get('/ready', async (_req, res) => {
    const checks = await Promise.allSettled([
      deps.checkDatabase(),
      deps.checkIntelligence(),
    ]);
    const database = checks[0].status === 'fulfilled';
    const intelligence = checks[1].status === 'fulfilled';
    res.status(database && intelligence ? 200 : 503).json(
      ReadinessSchema.parse({
        status: database && intelligence ? 'ready' : 'not_ready',
        checks: { database, intelligence },
      }),
    );
  });
  app.use((_req, res) => {
    res.status(404).json({ error: 'not_found' });
  });
  return app;
}
