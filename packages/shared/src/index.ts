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

export const EmergencyStatusSchema = z.enum([
  'REQUESTED',
  'ASSIGNED',
  'ACCEPTED',
  'EN_ROUTE',
  'AT_SCENE',
  'TO_HOSPITAL',
  'ARRIVED',
  'COMPLETED',
  'CANCELLED',
]);
export type EmergencyStatus = z.infer<typeof EmergencyStatusSchema>;
export const CreateIncidentSchema = z.object({
  requestKey: z.string().uuid(),
  description: z
    .string()
    .trim()
    .min(5, 'Describe what happened in at least 5 characters.')
    .max(500),
  location: z
    .string()
    .trim()
    .min(3, 'Add a location or nearby landmark.')
    .max(160),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
export const IncidentSchema = z.object({
  id: z.string(),
  description: z.string(),
  location: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  status: EmergencyStatusSchema,
  createdAt: z.string(),
  citizenName: z.string(),
  ambulance: z
    .object({
      id: z.string(),
      label: z.string(),
      crewName: z.string().nullable(),
    })
    .nullable(),
  hospital: z
    .object({
      id: z.string(),
      name: z.string(),
      confirmation: z.enum(['PENDING', 'CONFIRMED', 'ADMITTED']),
    })
    .nullable(),
  history: z.array(
    z.object({
      status: EmergencyStatusSchema,
      note: z.string(),
      actor: z.string(),
      at: z.string(),
    }),
  ),
});
export type Incident = z.infer<typeof IncidentSchema>;
export const IncidentListSchema = z.array(IncidentSchema);
export const NextStatus: Partial<Record<EmergencyStatus, EmergencyStatus>> = {
  ASSIGNED: 'ACCEPTED',
  ACCEPTED: 'EN_ROUTE',
  EN_ROUTE: 'AT_SCENE',
  AT_SCENE: 'TO_HOSPITAL',
  TO_HOSPITAL: 'ARRIVED',
  ARRIVED: 'COMPLETED',
};
export const StatusLabels: Record<EmergencyStatus, string> = {
  REQUESTED: 'Request received',
  ASSIGNED: 'Team assigned',
  ACCEPTED: 'Crew accepted',
  EN_ROUTE: 'Crew on the way',
  AT_SCENE: 'Crew at scene',
  TO_HOSPITAL: 'Travelling to hospital',
  ARRIVED: 'Arrived at hospital',
  COMPLETED: 'Patient admitted',
  CANCELLED: 'Cancelled',
};
export interface Network {
  hospitals: {
    id: string;
    name: string;
    address: string;
    synthetic: boolean;
    resources: {
      id: string;
      type: string;
      total: number;
      available: number;
      reserved: number;
      occupied: number;
    }[];
  }[];
  ambulances: {
    id: string;
    label: string;
    status: 'AVAILABLE' | 'ASSIGNED' | 'OFFLINE';
    synthetic: boolean;
  }[];
}

export const NetworkSchema = z.object({
  hospitals: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      address: z.string(),
      synthetic: z.boolean(),
      resources: z.array(
        z.object({
          id: z.string(),
          type: z.string(),
          total: z.number().int(),
          available: z.number().int(),
          reserved: z.number().int(),
          occupied: z.number().int(),
        }),
      ),
    }),
  ),
  ambulances: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      status: z.enum(['AVAILABLE', 'ASSIGNED', 'OFFLINE']),
      synthetic: z.boolean(),
    }),
  ),
});
