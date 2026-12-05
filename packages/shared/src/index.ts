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

export const RoleSchema = z.enum([
  'CITIZEN',
  'AMBULANCE',
  'HOSPITAL',
  'COMMAND',
]);
export type Role = z.infer<typeof RoleSchema>;
export const NameSchema = z
  .string()
  .trim()
  .min(2, 'Enter at least 2 characters.')
  .max(80);
export const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Enter a valid email address.')
  .max(254);
export const PasswordSchema = z
  .string()
  .min(12, 'Use at least 12 characters.')
  .max(128);
export const RegistrationSchema = z.object({
  name: NameSchema,
  email: EmailSchema,
  password: PasswordSchema,
});
export const LoginSchema = z.object({
  email: EmailSchema,
  password: z.string().min(1, 'Enter your password.').max(128),
});
export const PublicUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string().email(),
  role: RoleSchema,
  emailVerified: z.boolean(),
});
export type PublicUser = z.infer<typeof PublicUserSchema>;
export const PortalSchema = z.object({
  role: RoleSchema,
  user: PublicUserSchema,
  capabilities: z.array(z.string()),
});
export type Portal = z.infer<typeof PortalSchema>;
