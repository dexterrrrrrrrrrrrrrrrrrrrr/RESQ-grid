import { useEffect, useState } from 'react';
export function Freshness({
  at,
  minutes = 15,
  paused = false,
}: {
  at: string | null;
  minutes?: number;
  paused?: boolean;
}) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  const age = at
    ? Math.max(0, Math.floor((now - new Date(at).getTime()) / 60000))
    : null;
  const stale =
    paused || age === null || now - new Date(at!).getTime() > minutes * 60000;
  return (
    <span
      className={`freshness ${stale ? 'freshness-stale' : ''}`}
      role="status"
    >
      {paused
        ? 'Location sharing paused'
        : age === null
          ? 'No update recorded'
          : `${stale ? 'Needs verification' : 'Recent update'} · ${age < 1 ? 'less than a minute' : `${age} min`} ago`}
    </span>
  );
}
