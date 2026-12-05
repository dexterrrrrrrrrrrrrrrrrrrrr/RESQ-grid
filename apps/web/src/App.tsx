import { BrowserRouter, Routes, Route, Link, useLocation } from 'react-router';
import { CircleAlert } from 'lucide-react';
import { SessionProvider, useSession } from './lib/session';
import { Landing } from './pages/Landing';
import { AuthPage } from './pages/AuthPage';
import {
  PortalLayout,
  Overview,
  ModulePage,
  AccountPage,
  NotFound,
} from './pages/Portal';
import { FoundationStatus } from './pages/FoundationStatus';
import { Button } from './components/ui/button';
function AppRoutes() {
  const { loading, error, refresh } = useSession();
  const location = useLocation();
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
