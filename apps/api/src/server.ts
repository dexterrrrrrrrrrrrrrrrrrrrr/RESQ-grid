import 'dotenv/config';
import { bootstrapOwner } from './bootstrap-owner.js';
import { listenConfig } from './listen-config.js';
import { createDatabase } from './database.js';
import { HealthSchema, PortSchema } from '@resq/shared';
import { z } from 'zod';
import { createEmergencyRouter } from './emergencies.js';
import { attachRealtime } from './realtime.js';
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
try {
  const ownerSetup = await bootstrapOwner(prisma);
  delete process.env.BOOTSTRAP_OWNER_PASSWORD;
  if (ownerSetup !== 'disabled')
    console.log(`Command owner setup: ${ownerSetup}.`);
} catch {
  console.error('Private command owner setup failed. Check its configuration.');
  await prisma.$disconnect();
  process.exit(1);
}
const auth = createAuth(prisma, env.BETTER_AUTH_SECRET, env.WEB_ORIGIN);
const updates = {
  publishNetwork: async () => {},
  publish: async (_id: string) => {
    void _id;
  },
};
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
  auth,
  createEmergencyRouter(
    prisma,
    auth,
    (id) => updates.publish(id),
    false,
    () => updates.publishNetwork(),
  ),
);
const listener = listenConfig(process.env);
const server = app.listen(listener.port, listener.host, () =>
  console.log(`API listening on ${listener.host}:${listener.port}`),
);
const realtime = attachRealtime(server, auth, prisma, env.WEB_ORIGIN);
updates.publish = realtime.publish;
updates.publishNetwork = realtime.publishNetwork;
server.on('error', () => {
  console.error('API could not bind its configured port.');
  process.exit(1);
});
let closing = false;
const shutdown = () => {
  if (closing) return;
  closing = true;
  const deadline = setTimeout(() => process.exit(1), 5000);
  deadline.unref();
  realtime.io.disconnectSockets(true);
  void realtime.io
    .close()
    .then(() => prisma.$disconnect())
    .then(() => process.exit(0));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
