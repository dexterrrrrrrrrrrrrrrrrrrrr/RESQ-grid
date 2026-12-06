import { SharedTracking } from './components/TrustedTracking';
import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Link, useLocation } from 'react-router';
import { CircleAlert } from 'lucide-react';
import { SessionProvider, useSession } from './lib/session';
import { Landing } from './pages/Landing';
import { ImmediateSos } from './pages/ImmediateSos';
import { AuthPage } from './pages/AuthPage';
import { FoundationStatus } from './pages/FoundationStatus';
import { Button } from './components/ui/button';

// Load staff dashboards only after entering a workspace. SOS stays immediate.
const PortalLayout = lazy(() =>
  import('./pages/Portal').then((m) => ({ default: m.PortalLayout })),
);
const Overview = lazy(() =>
  import('./pages/Portal').then((m) => ({ default: m.Overview })),
);
const ModulePage = lazy(() =>
  import('./pages/Portal').then((m) => ({ default: m.ModulePage })),
);
const AccountPage = lazy(() =>
  import('./pages/Portal').then((m) => ({ default: m.AccountPage })),
);
const NotFound = lazy(() =>
  import('./pages/Portal').then((m) => ({ default: m.NotFound })),
);
function AppRoutes() {
  const { loading, error, refresh } = useSession();
  const location = useLocation();
  if (location.pathname === '/track')
    return <SharedTracking key={location.hash} />;
  if (location.pathname === '/sos') return <ImmediateSos />;
  if (location.pathname === '/') return <Landing />;
  if (location.pathname === '/status') return <FoundationStatus />;
  if (loading)
    return (
      <div className="center-state" role="status">
        <span className="spinner" />
        Connecting to RESQ Grid…
      </div>
    );
  if (error)
    return (
      <div className="center-state">
        <CircleAlert size={36} />
        <h1>Let's reconnect.</h1>
        <p>{error}</p>
        <Button onClick={() => void refresh()}>Try again</Button>
        <Link to="/status">Check connection status</Link>
      </div>
    );
  return (
    <Suspense
      fallback={
        <div className="center-state" role="status">
          Opening your workspace…
        </div>
      }
    >
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<AuthPage />} />
        <Route path="/signup" element={<AuthPage signup />} />
        <Route path="/status" element={<FoundationStatus />} />
        <Route path="/:workspace" element={<PortalLayout />}>
          <Route index element={<Overview />} />
          <Route path="account" element={<AccountPage />} />
          <Route path=":module" element={<ModulePage />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
export function App() {
  return (
    <BrowserRouter>
      <SessionProvider>
        <AppRoutes />
      </SessionProvider>
    </BrowserRouter>
  );
}
