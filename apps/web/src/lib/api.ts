export class NetworkError extends Error {}
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...options,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...options.headers },
      signal: options.signal ?? AbortSignal.timeout(10000),
    });
  } catch (error) {
    if (
      options.signal?.aborted &&
      options.signal.reason?.name !== 'TimeoutError'
    )
      throw error;
    if (typeof window !== 'undefined')
      window.dispatchEvent(new CustomEvent('resq-network', { detail: false }));
    throw new NetworkError(
      'Connection unavailable. Delivery is unconfirmed. Check the latest request before retrying a change.',
    );
  }
  if (typeof window !== 'undefined')
    window.dispatchEvent(
      new CustomEvent('resq-network', { detail: response.status < 500 }),
    );
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new HttpError(
      response.status,
      data?.message ??
        (response.status === 401
          ? 'Please sign in again.'
          : response.status === 429
            ? 'Too many attempts. Please wait a minute and try again.'
            : 'We could not complete that request. Please try again.'),
    );
  return data as T;
}
