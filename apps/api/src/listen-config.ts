import { z } from 'zod';
import { PortSchema } from '@resq/shared';
export function listenConfig(env: Record<string, string | undefined>) {
  return z
    .object({
      port: PortSchema,
      host: z.enum(['127.0.0.1', '0.0.0.0']),
    })
    .parse({
      port: env.PORT ?? env.API_PORT ?? '4000',
      host: env.API_BIND_HOST ?? '127.0.0.1',
    });
}
