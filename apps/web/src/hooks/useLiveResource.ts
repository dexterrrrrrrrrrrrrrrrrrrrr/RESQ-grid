import { useCallback, useEffect, useState } from 'react';
import type { z } from 'zod';
import { api, HttpError } from '../lib/api';
export function useLiveResource<T>(path: string, schema: z.ZodType<T>) {
  const [data, setData] = useState<T | null>(null),
    [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((n) => n + 1), []);
  useEffect(() => {
    let active = true,
      controller: AbortController | undefined;
    async function load() {
      controller?.abort();
      const pending = new AbortController();
      controller = pending;
      try {
        const result = schema.parse(
          await api(path, {
            signal: AbortSignal.any([
              pending.signal,
              AbortSignal.timeout(8000),
            ]),
          }),
        );
        if (active && !pending.signal.aborted) {
          setData(result);
          setError('');
        }
      } catch (e) {
        if (active && !pending.signal.aborted) {
          if (e instanceof HttpError && [401, 403, 404].includes(e.status))
            setData(null);
          setError(
            'Could not refresh. Displayed information may be out of date.',
          );
        }
      }
    }
    const reload = () => void load();
    void load();
    const timer = setInterval(reload, 15000);
    window.addEventListener('focus', reload);
    window.addEventListener('online', reload);
    window.addEventListener('resq-incident-update', reload);
    return () => {
      active = false;
      controller?.abort();
      clearInterval(timer);
      window.removeEventListener('focus', reload);
      window.removeEventListener('online', reload);
      window.removeEventListener('resq-incident-update', reload);
    };
  }, [path, schema, revision]);
  return { data, error, refresh };
}
