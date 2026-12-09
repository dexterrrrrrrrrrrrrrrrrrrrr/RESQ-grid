import { PublicUserSchema, type PublicUser } from '@resq/shared';
import { api, NetworkError } from './api';
let pending: Promise<PublicUser> | null = null;
export function citizenSession(): Promise<PublicUser> {
  // Duplicate taps in one page share a single session-creation request.
  if (!pending) {
    pending = api<{ user: unknown }>('/auth/sign-in/anonymous', {
      method: 'POST',
      body: '{}',
      // Free hosting may need longer than the normal request budget to wake.
      signal: AbortSignal.timeout(60000),
    })
      .then((data) => PublicUserSchema.parse(data.user))
      .catch((error: unknown) => {
        if (error instanceof NetworkError)
          throw new NetworkError(
            'Could not connect your SOS session. Check your connection and try again. Opening the voice assistant does not send an SOS.',
          );
        throw error;
      })
      .finally(() => {
        pending = null;
      });
  }
  return pending;
}
