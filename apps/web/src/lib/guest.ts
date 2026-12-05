import { PublicUserSchema, type PublicUser } from '@resq/shared';
import { api } from './api';
let pending: Promise<PublicUser> | null = null;
export function citizenSession(): Promise<PublicUser> {
  // Duplicate taps in one page share a single session-creation request.
  if (!pending) {
    pending = api<{ user: unknown }>('/auth/sign-in/anonymous', {
      method: 'POST',
      body: '{}',
    })
      .then((data) => PublicUserSchema.parse(data.user))
      .finally(() => {
        pending = null;
      });
  }
  return pending;
}
