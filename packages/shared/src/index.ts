import { z } from 'zod';
export const HealthSchema = z.object({
  service: z.enum(['api', 'intelligence']),
  status: z.literal('ok'),
  phase: z.literal(0),
});
export type Health = z.infer<typeof HealthSchema>;
export const ReadinessSchema = z.object({
  status: z.enum(['ready', 'not_ready']),
  checks: z.object({ database: z.boolean(), intelligence: z.boolean() }),
});
export type Readiness = z.infer<typeof ReadinessSchema>;
export const PortSchema = z.coerce.number().int().min(1024).max(65535);
