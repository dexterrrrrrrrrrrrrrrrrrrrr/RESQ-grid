import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createCrewTracker, type CrewTrackingState } from '../lib/crew-tracker';
import { watchCrewLocation } from '../lib/crew-location';
import { locationAvailable } from '../lib/location';
import { api } from '../lib/api';
import { Button } from './ui/button';
import { Freshness } from './Freshness';
import { Link } from 'react-router';
type Tracker = ReturnType<typeof createCrewTracker>;
const Context = createContext<
  (CrewTrackingState & { start: () => void; stop: () => Promise<void> }) | null
>(null);
export function CrewLocationProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) {
  const [state, setState] = useState<CrewTrackingState>({
    sharing: false,
    fix: null,
    error: '',
  });
  const tracker = useRef<Tracker | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const current = createCrewTracker({
      watch: (fix, error) => {
        locationAvailable();
        return watchCrewLocation(navigator.geolocation, fix, error);
      },
      send: (path, body) =>
        api(path, {
          method: 'POST',
          body: JSON.stringify(body),
          keepalive: true,
        }),
      onState: setState,
    });
    tracker.current = current;
    return () => {
      tracker.current = null;
      current.dispose();
    };
  }, [enabled]);
  return (
    <Context.Provider
      value={{
        ...state,
        start: () => tracker.current?.start(),
        stop: () => tracker.current?.stop() ?? Promise.resolve(),
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useCrewLocation() {
  const state = useContext(Context);
  if (!state) throw new Error('Crew location needs the workspace provider.');
  return state;
}
export function CrewLocationStatus() {
  const { sharing, fix, error, stop } = useCrewLocation();
  return (
    <section
      className="workspace-card settings-card"
      aria-label="Crew location status"
    >
      <h2>
        {sharing
          ? 'Crew location sharing is active'
          : 'Crew location sharing is off'}
      </h2>
      <Freshness at={fix?.timestamp ?? null} minutes={2} paused={!sharing} />
      {fix && (
        <p>
          Last server-confirmed fix:{' '}
          {new Date(fix.timestamp).toLocaleTimeString()} · ±
          {Math.round(fix.accuracy)} m.
        </p>
      )}
      <p>
        {sharing
          ? 'Sharing continues while you move between this workspace’s pages. Keep the app in the foreground: a locked phone or background browser can pause GPS.'
          : 'Start sharing from your vehicle overview. A fresh server-confirmed fix is required for dispatch.'}
      </p>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {sharing ? (
        <Button variant="outline" onClick={() => void stop().catch(() => {})}>
          Stop sharing location
        </Button>
      ) : (
        <Link to="/ambulance">Open vehicle overview</Link>
      )}
    </section>
  );
}
