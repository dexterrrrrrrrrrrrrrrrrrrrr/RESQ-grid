import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { PublicUserSchema, type PublicUser } from '@resq/shared';
import { api } from './api';
interface SessionState {
  user: PublicUser | null;
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
  setUser: (user: PublicUser | null) => void;
}
const Context = createContext<SessionState | null>(null);
export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    setError('');
    try {
      const data = await api<{ user: unknown } | null>('/auth/get-session');
      setUser(data ? PublicUserSchema.parse(data.user) : null);
    } catch {
      setError('We could not connect to RESQ Grid. Please try again.');
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const focus = () => {
      void refresh();
    };
    window.addEventListener('focus', focus);
    return () => window.removeEventListener('focus', focus);
  }, [refresh]);
  return (
    <Context.Provider value={{ user, loading, error, refresh, setUser }}>
      {children}
    </Context.Provider>
  );
}
export function useSession() {
  const value = useContext(Context);
  if (!value) throw new Error('Missing session provider');
  return value;
}
