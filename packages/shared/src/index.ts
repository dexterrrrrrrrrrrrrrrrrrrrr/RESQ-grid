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
  isAnonymous: z.boolean().default(false),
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
export const SosLanguageSchema = z.enum(['en-IN', 'hi-IN', 'kn-IN']);
export type SosLanguage = z.infer<typeof SosLanguageSchema>;
export const SosLanguages: Record<SosLanguage, string> = {
  'en-IN': 'English',
  'hi-IN': 'हिन्दी · Hindi',
  'kn-IN': 'ಕನ್ನಡ · Kannada',
};
export const TranslateSosSchema = z.object({
  text: z.string().trim().min(5).max(500),
  language: z.enum(['hi-IN', 'kn-IN']),
});
export const SosTranslationSchema = z.object({
  english: z.string().trim().min(5).max(1000),
});
export const CreateIncidentSchema = z.object({
  requestKey: z.string().uuid(),
  sourceLanguage: SosLanguageSchema.default('en-IN'),
  englishTranslation: z
    .string()
    .trim()
    .min(5)
    .max(1000)
    .nullable()
    .default(null),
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
  sourceLanguage: SosLanguageSchema.default('en-IN'),
  englishTranslation: z.string().nullable().default(null),
  location: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  status: EmergencyStatusSchema,
  createdAt: z.string(),
  citizenName: z.string(),
  priority: z.number().default(1),
  requirement: z.string().default('GENERAL'),
  decision: z.string().nullable().default(null),
  ambulance: z
    .object({
      id: z.string(),
      label: z.string(),
      crewName: z.string().nullable(),
      latitude: z.number().optional(),
      longitude: z.number().optional(),
      locationAt: z.string().nullable().optional(),
      accuracy: z.number().nullable().optional(),
      sharing: z.boolean().optional(),
    })
    .nullable(),
  hospital: z
    .object({
      id: z.string(),
      name: z.string(),
      latitude: z.number().optional(),
      longitude: z.number().optional(),
      confirmation: z.enum(['PENDING', 'CONFIRMED', 'ADMITTED', 'DISCHARGED']),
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
export const NetworkSchema = z.object({
  hospitals: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      address: z.string(),
      latitude: z.number(),
      longitude: z.number(),
      specialties: z.array(z.string()),
      synthetic: z.boolean(),
      resources: z.array(
        z.object({
          id: z.string(),
          type: z.string(),
          total: z.number().int(),
          available: z.number().int(),
          reserved: z.number().int(),
          occupied: z.number().int(),
          updatedAt: z.string(),
        }),
      ),
    }),
  ),
  ambulances: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      status: z.enum(['AVAILABLE', 'ASSIGNED', 'OFFLINE']),
      latitude: z.number(),
      longitude: z.number(),
      locationAt: z.string().nullable(),
      accuracy: z.number().nullable(),
      sharing: z.boolean(),
      synthetic: z.boolean(),
    }),
  ),
});

export const CoordinatesSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
export const PositionSchema = CoordinatesSchema.extend({
  accuracy: z.number().min(0).max(100000),
  timestamp: z.string().datetime(),
});
export const HospitalInputSchema = CoordinatesSchema.extend({
  name: z.string().trim().min(3).max(120),
  address: z.string().trim().min(3).max(160),
  specialties: z
    .array(z.enum(['GENERAL', 'TRAUMA', 'CARDIAC', 'STROKE', 'PEDIATRIC']))
    .min(1)
    .max(5),
});
export const VehicleInputSchema = z.object({
  label: z.string().trim().min(2).max(40),
  status: z.enum(['AVAILABLE', 'OFFLINE']),
});
export const CapacityInputSchema = z.object({
  total: z.number().int().min(0).max(10000),
  expectedUpdatedAt: z.string().datetime(),
});
export const ClinicalRequirementSchema = z.object({
  priority: z.number().int().min(1).max(3),
  requirement: z.enum(['GENERAL', 'TRAUMA', 'CARDIAC', 'STROKE', 'PEDIATRIC']),
});
export const PlaceSchema = CoordinatesSchema.extend({
  id: z.string(),
  name: z.string(),
});
export const RouteSchema = z.object({
  distance: z.number().min(0),
  duration: z.number().min(0),
  coordinates: z.array(z.tuple([z.number(), z.number()])),
  source: z.literal('OSRM'),
});

export type Network = z.infer<typeof NetworkSchema>;
export const PlanningInputSchema = CoordinatesSchema.extend({
  name: z.string().trim().min(3).max(100),
  count: z.number().int().min(1).max(20),
  radius: z.number().min(0.1).max(30),
  seed: z.number().int().min(1).max(2147483647),
  closedResources: z.array(z.string()).max(20),
});

export const InviteInputSchema = z.object({
  email: EmailSchema,
  role: z.enum(['AMBULANCE', 'HOSPITAL']),
});
export const DoctorInputSchema = z.object({
  name: NameSchema,
  specialty: z.string().trim().min(2).max(80),
});
export const CareInputSchema = z.object({
  handover: z.string().trim().max(4000),
  doctorId: z.string().uuid().nullable(),
  expectedUpdatedAt: z.string().datetime().nullable(),
});
export const HospitalCareSchema = z.object({
  doctors: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      specialty: z.string(),
      active: z.boolean(),
    }),
  ),
  patients: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      status: EmergencyStatusSchema,
      reservation: z.string(),
      care: z
        .object({
          handover: z.string(),
          doctorId: z.string().nullable(),
          admittedAt: z.string().nullable(),
          dischargedAt: z.string().nullable(),
          updatedAt: z.string(),
        })
        .nullable(),
    }),
  ),
});

export const CoverageInputSchema = z.object({
  responseMinutes: z.number().int().min(5).max(30).default(10),
});
export const CoverageResultSchema = z.object({
  calculated: z.boolean(),
  generatedAt: z.string().datetime(),
  sampleSize: z.number().int(),
  crewCount: z.number().int(),
  postCount: z.number().int(),
  responseMinutes: z.number(),
  baselinePercent: z.number(),
  proposedPercent: z.number(),
  warnings: z.array(z.string()),
  moves: z.array(
    z.object({
      ambulanceId: z.string(),
      label: z.string(),
      hospitalId: z.string(),
      hospital: z.string(),
      latitude: z.number(),
      longitude: z.number(),
      travelMinutes: z.number(),
    }),
  ),
});
export const HandoverCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^(?:RESQ-HANDOVER:)?[A-Za-z0-9_-]{32}$/),
});
export const HandoverIssuedSchema = z.object({
  code: z.string(),
  expiresAt: z.string().datetime(),
});

export const SosAssistInputSchema = z.object({
  transcript: z.string().trim().min(5).max(2000),
  hasLocation: z.boolean(),
  cloudConsent: z.boolean().optional(),
});
export const SosAssistResultSchema = z.object({
  description: z.string().min(5).max(500),
  locationHint: z.string().nullable(),
  question: z.string(),
  model: z.string(),
  source: z.enum(['LOCAL_MODEL', 'NVIDIA_MODEL']),
});

export const AssignmentReadinessSchema = z.object({
  ready: z.boolean(),
  checkedAt: z.string().datetime(),
  radiusKm: z.literal(50),
  eligibleCrewCount: z.number().int().min(0),
  eligibleBedCount: z.number().int().min(0),
  blockers: z.array(z.string()),
});
export type AssignmentReadiness = z.infer<typeof AssignmentReadinessSchema>;

export const SendMessageSchema = z
  .object({
    clientKey: z.string().uuid(),
    body: z.string().trim().min(1).max(1000),
  })
  .strict();
export const MessageAcknowledgementSchema = z.object({
  name: z.string(),
  role: RoleSchema,
  at: z.string().datetime(),
});
export const IncidentMessageSchema = z.object({
  isOwn: z.boolean(),
  acknowledgedByMe: z.boolean(),
  acknowledgements: z.array(MessageAcknowledgementSchema),
  id: z.string().uuid(),
  senderName: z.string(),
  senderRole: RoleSchema,
  body: z.string(),
  createdAt: z.string().datetime(),
});
export type IncidentMessage = z.infer<typeof IncidentMessageSchema>;
export const MessagePageSchema = z.object({
  messages: z.array(IncidentMessageSchema),
  nextBefore: z.string().uuid().nullable(),
});

export const ReportInputSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    text: z.string().trim().min(30).max(12000),
    consent: z.literal(true),
    save: z.boolean().default(false),
  })
  .strict();
export const ReportFindingSchema = z.object({
  test: z.string(),
  value: z.string(),
  unit: z.string().nullable(),
  reference: z.string().nullable(),
  quote: z.string(),
  comparison: z.enum(['ABOVE', 'BELOW', 'WITHIN', 'NOT_COMPARED']),
  explanation: z.string(),
  question: z.string(),
  sourceUrl: z.string().url(),
});
export const ReportAnalysisSchema = z.object({
  findings: z.array(ReportFindingSchema).min(1).max(20),
  model: z.string(),
  analyzedAt: z.string().datetime(),
  limitations: z.array(z.string()),
});
export const ReportDocumentSchema = z.object({
  id: z.string().uuid().nullable(),
  title: z.string(),
  text: z.string(),
  analysis: ReportAnalysisSchema,
  createdAt: z.string().datetime(),
});
export type ReportDocument = z.infer<typeof ReportDocumentSchema>;
export const ReportListSchema = z.array(
  z.object({
    id: z.string().uuid(),
    title: z.string(),
    createdAt: z.string().datetime(),
  }),
);

export const TrackingLinkInputSchema = z.object({
  shareLocation: z.boolean().default(false),
  hours: z.union([z.literal(1), z.literal(6), z.literal(24)]).default(1),
});
export const TrackingLinkSchema = z.object({
  shareLocation: z.boolean().default(false),
  id: z.string().uuid(),
  expiresAt: z.string().datetime(),
  createdAt: z.string().datetime(),
  revokedAt: z.string().datetime().nullable(),
});
const SharedLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
export const SharedTrackingSchema = z.object({
  location: SharedLocationSchema.nullable().default(null),
  ambulanceLocation: SharedLocationSchema.extend({
    updatedAt: z.string().datetime(),
    accuracy: z.number().nullable(),
  })
    .nullable()
    .default(null),
  status: EmergencyStatusSchema,
  updatedAt: z.string().datetime(),
  checkedAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
  hospital: z.string().nullable(),
  timeline: z.array(
    z.object({ status: EmergencyStatusSchema, at: z.string().datetime() }),
  ),
});

export const VitalValuesSchema = z
  .object({
    spo2: z.number().finite().min(0).max(100).optional(),
    heartRate: z.number().finite().min(0).max(350).optional(),
    respiratoryRate: z.number().finite().min(0).max(150).optional(),
    temperature: z.number().finite().min(10).max(50).optional(),
  })
  .strict()
  .refine(
    (v) => Object.values(v).some((x) => x !== undefined),
    'Enter at least one measured vital.',
  );
export const VitalInputSchema = z
  .object({
    clientKey: z.string().uuid(),
    measuredAt: z.string().datetime({ offset: true }),
    values: VitalValuesSchema,
  })
  .strict();
export const VitalReadingSchema = z.object({
  id: z.string(),
  measuredAt: z.string().datetime(),
  createdAt: z.string().datetime(),
  source: z.literal('CREW_MANUAL'),
  recordedBy: z.string(),
  values: VitalValuesSchema,
  fhirSyncedAt: z.string().datetime().nullable(),
});
export const VitalsViewSchema = z.object({
  readings: z.array(VitalReadingSchema),
  fhirConfigured: z.boolean(),
  canRecord: z.boolean(),
});

export const ReadinessInputSchema = z
  .object({
    version: z.number().int().nonnegative(),
    bedReady: z.boolean(),
    equipmentReady: z.boolean(),
    doctorId: z.string().uuid().nullable(),
    instructions: z.string().trim().max(1000),
  })
  .strict();
export const HospitalReadinessSchema = ReadinessInputSchema.extend({
  canEdit: z.boolean(),
  hospitalConfirmed: z.boolean(),
  ready: z.boolean(),
  doctorName: z.string().nullable(),
  updatedAt: z.string().datetime().nullable(),
  updatedBy: z.string().nullable(),
  doctors: z.array(
    z.object({ id: z.string(), name: z.string(), specialty: z.string() }),
  ),
});
export const EscalationFeedSchema = z.object({
  checkedAt: z.string().datetime(),
  limited: z.boolean(),
  alerts: z.array(
    z.object({
      incidentId: z.string(),
      priority: z.number(),
      kind: z.enum(['DISPATCH_WAIT', 'CREW_WAIT', 'HOSPITAL_WAIT', 'CREW_GPS']),
      occurrence: z.string(),
      reason: z.string(),
      since: z.string().datetime(),
      acknowledgedAt: z.string().datetime().nullable(),
      acknowledgedBy: z.string().nullable(),
    }),
  ),
});
export const ReassignmentOptionsSchema = z.object({
  assignmentId: z.string().uuid(),
  candidates: z.array(
    z.object({
      id: z.string().uuid(),
      label: z.string(),
      crewName: z.string(),
      distanceKm: z.number().nonnegative(),
    }),
  ),
});

export const CapacityReviewRequestSchema = z
  .object({
    clientKey: z.string().uuid(),
    requirement: ClinicalRequirementSchema.shape.requirement,
    reason: z.string().trim().min(10).max(1000),
  })
  .strict();
export const CapacityReviewDecisionSchema = z
  .object({
    reviewId: z.string().uuid(),
    version: z.number().int().positive(),
    status: z.enum(['KEEP_RESERVATION', 'SEEK_ALTERNATIVE']),
    opinion: z.string().trim().min(10).max(1000),
    alternativeResourceId: z.string().uuid().nullable(),
    coordinated: z.literal(true),
  })
  .strict()
  .refine(
    (v) =>
      v.status === 'SEEK_ALTERNATIVE'
        ? !!v.alternativeResourceId
        : v.alternativeResourceId === null,
    'Select a hospital only when seeking an alternative.',
  );
export const CapacityReviewRowSchema = z.object({
  id: z.string(),
  incidentId: z.string(),
  requirement: z.string(),
  reason: z.string(),
  requesterName: z.string(),
  createdAt: z.string().datetime(),
  status: z.enum(['PENDING', 'KEEP_RESERVATION', 'SEEK_ALTERNATIVE']),
  reviewerName: z.string().nullable(),
  reviewedAt: z.string().datetime().nullable(),
  opinion: z.string().nullable(),
  alternativeName: z.string().nullable(),
  version: z.number(),
});
export const CapacityReviewViewSchema = z.object({
  canRequest: z.boolean(),
  canReview: z.boolean(),
  checkedAt: z.string().datetime(),
  reviews: z.array(CapacityReviewRowSchema),
  alternatives: z.array(
    z.object({
      resourceId: z.string(),
      hospitalName: z.string(),
      available: z.number(),
      distanceKm: z.number(),
      reportedAt: z.string().datetime(),
    }),
  ),
});
export const CapacityReviewQueueSchema = z.object({
  reviews: z.array(CapacityReviewRowSchema),
  limited: z.boolean(),
});
