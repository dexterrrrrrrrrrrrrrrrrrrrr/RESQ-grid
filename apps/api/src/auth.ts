import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { APIError } from 'better-auth/api';
import { anonymous } from 'better-auth/plugins';
import { NameSchema, RoleSchema } from '@resq/shared';
import type { createDatabase } from './database.js';

export function createAuth(
  db: ReturnType<typeof createDatabase>,
  secret: string,
  origin: string,
) {
  const trustedOrigins = [origin];
  const local = new URL(origin);
  if (['localhost', '127.0.0.1'].includes(local.hostname)) {
    local.hostname = local.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
    trustedOrigins.push(local.origin);
  }
  return betterAuth({
    appName: 'RESQ Grid',
    plugins: [
      anonymous({
        generateName: () => 'Citizen requesting help',
        disableDeleteAnonymousUser: true,
        onLinkAccount: async ({ anonymousUser, newUser }) => {
          // Only citizen credentials inherit a device's citizen history.
          // Staff sign-ins never receive incidents through this hook.
          if (newUser.user.role !== 'CITIZEN' || newUser.user.isAnonymous)
            return;
          await db.$transaction(async (tx) => {
            const source = await tx.patient.findUnique({
              where: { userId: anonymousUser.user.id },
            });
            if (!source) return;
            const target = await tx.patient.upsert({
              where: { userId: newUser.user.id },
              create: { userId: newUser.user.id },
              update: {},
            });
            await tx.emergencyIncident.updateMany({
              where: { patientId: source.id },
              data: { patientId: target.id },
            });
            // Revoke the previous guest session after transferring ownership.
            await tx.session.deleteMany({
              where: { userId: anonymousUser.user.id },
            });
          });
        },
      }),
    ],
    secret,
    baseURL: origin,
    basePath: '/api/auth',
    trustedOrigins,
    database: prismaAdapter(db, { provider: 'postgresql' }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      requireEmailVerification: false,
    },
    session: {
      expiresIn: 60 * 60 * 24,
      updateAge: 60 * 60,
      cookieCache: { enabled: false },
    },
    user: {
      additionalFields: {
        role: {
          type: RoleSchema.options,
          defaultValue: 'CITIZEN',
          required: true,
          input: false,
        },
      },
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 100,
      customRules: {
        '/sign-in/email': { window: 60, max: 10 },
        '/sign-up/email': { window: 60, max: 5 },
        '/sign-in/anonymous': { window: 60, max: 5 },
      },
    },
    advanced: {
      ipAddress: { ipAddressHeaders: ['x-resq-client-ip'] },
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: 'lax',
        secure: origin.startsWith('https://'),
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const name = NameSchema.safeParse(user.name);
            if (!name.success)
              throw new APIError('BAD_REQUEST', {
                message: 'Name must contain 2 to 80 characters.',
              });
            return {
              data: {
                ...user,
                name: name.data,
                email: user.email.trim().toLowerCase(),
                role: 'CITIZEN',
              },
            };
          },
        },
        update: {
          before: async (user) => {
            if (
              user.name !== undefined &&
              !NameSchema.safeParse(user.name).success
            )
              throw new APIError('BAD_REQUEST', {
                message: 'Name must contain 2 to 80 characters.',
              });
            return {
              data: {
                ...user,
                ...(user.name !== undefined ? { name: user.name.trim() } : {}),
              },
            };
          },
        },
      },
    },
  });
}
export type Auth = ReturnType<typeof createAuth>;
