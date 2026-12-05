import 'dotenv/config';
import { createDatabase } from './database.js';
import { HealthSchema, PortSchema } from '@resq/shared';
import { z } from 'zod';
import { createAuth } from './auth.js';
import { createApp } from './app.js';
const config = z
  .object({
    BETTER_AUTH_SECRET: z.string().min(32),
    DATABASE_URL: z
      .string()
      .url()
      .refine(
        (v) => v.startsWith('postgresql://') || v.startsWith('postgres://'),
      ),
    API_PORT: PortSchema.default(4000),
    WEB_ORIGIN: z.string().url().default('http://localhost:5173'),
    INTELLIGENCE_URL: z.string().url().default('http://127.0.0.1:8000'),
  })
  .safeParse(process.env);
if (!config.success) {
  console.error('Invalid configuration. Run npm run setup and check .env.');
  process.exit(1);
}
const env = config.data;
const prisma = createDatabase();
const app = createApp(
  {
    checkDatabase: async () => {
      await prisma.$queryRaw`SELECT 1`;
    },
    checkIntelligence: async () => {
      const response = await fetch(`${env.INTELLIGENCE_URL}/health`, {
        signal: AbortSignal.timeout(2000),
      });
      if (
        !response.ok ||
        HealthSchema.parse(await response.json()).service !== 'intelligence'
      )
        throw new Error('Intelligence unavailable');
    },
  },
  env.WEB_ORIGIN,
  createAuth(prisma, env.BETTER_AUTH_SECRET, env.WEB_ORIGIN),
);
const server = app.listen(env.API_PORT, '127.0.0.1', () =>
  console.log(`API listening on http://localhost:${env.API_PORT}`),
);
server.on('error', () => {
  console.error('API could not bind its localhost port.');
  process.exit(1);
});
let closing = false;
const shutdown = () => {
  if (closing) return;
  closing = true;
  const deadline = setTimeout(() => process.exit(1), 5000);
  deadline.unref();
  server.close(() => {
    void prisma.$disconnect().then(() => process.exit(0));
  });
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
