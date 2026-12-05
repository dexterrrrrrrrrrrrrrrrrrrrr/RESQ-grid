import { ReportsWorkspace } from './ReportsWorkspace';
import {
  CrewLocationProvider,
  CrewLocationStatus,
  useCrewLocation,
} from '../components/CrewLocationProvider';
import { ConsultationWorkspace } from './ConsultationWorkspace';
import { CoverageWorkspace } from './CoverageWorkspace';
import { HospitalWorkspace } from './HospitalWorkspace';
import { TeamWorkspace, ClaimInvite } from './TeamWorkspace';
import { OfflineStatus } from '../components/OfflineStatus';
import { offlineEnabled, offlineDb, cachedProfile } from '../lib/offline';
import { PlanningWorkspace } from './PlanningWorkspace';
import { MapWorkspace } from './MapWorkspace';
import { CareWorkspace } from './CareWorkspace';
import { useEffect, useState, type FormEvent } from 'react';
import {
  Link,
  NavLink,
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router';
import {
  CircleAlert,
  LogOut,
  Menu,
  X,
  ShieldCheck,
  LockKeyhole,
  CircleCheck,
} from 'lucide-react';
import {
  NameSchema,
  PortalSchema,
  type Portal as PortalData,
  type Role,
} from '@resq/shared';
import { Brand } from '../components/Brand';
import { Button } from '../components/ui/button';
import { useSession } from '../lib/session';
import { api, HttpError, NetworkError } from '../lib/api';
import { commonNavigation, portals, portalPath } from '../data/portals';

export function PortalLayout() {
  const { user } = useSession();
  return (
    <CrewLocationProvider
      key={`${user?.id}:${user?.role}`}
      enabled={user?.role === 'AMBULANCE'}
    >
      <PortalContents />
    </CrewLocationProvider>
  );
}
function PortalContents() {
  const crewLocation = useCrewLocation();
  const { workspace } = useParams();
  const { user, setUser } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const [data, setData] = useState<PortalData | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [mobile, setMobile] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const role = (Object.keys(portals) as Role[]).find(
    (key) => portals[key].slug === workspace,
  );
  const userId = user?.id;
  const userRole = user?.role;
  useEffect(() => {
    if (!role || !userId || role !== userRole) return;
    const controller = new AbortController();
    setData(null);
    setError('');
    api<unknown>(`/portals/${role}`, { signal: controller.signal })
      .then((raw) => {
        if (!controller.signal.aborted) setData(PortalSchema.parse(raw));
      })
      .catch(async (err) => {
        if (controller.signal.aborted) return;
        if (
          err instanceof NetworkError &&
          userId &&
          (await offlineEnabled(userId))
        ) {
          const cached = await cachedProfile();
          if (cached?.id === userId) {
            setData(
              PortalSchema.parse({
                role,
                user: cached,
                capabilities: ['offline'],
              }),
            );
            return;
          }
        }
        if (err instanceof HttpError && err.status === 401) setUser(null);
        else
          setError(
            err instanceof HttpError && err.status === 403
              ? 'Your account does not have access to this workspace.'
              : 'Your workspace could not be loaded. Please try again.',
          );
      });
    return () => controller.abort();
  }, [role, userId, userRole, retry, setUser]);
  useEffect(() => {
    setMobile(false);
  }, [location.pathname]);
  if (!user) return <Navigate to="/login" replace />;
  if (!role) return <NotFound />;
  if (role !== user.role)
    return (
      <div className="center-state">
        <LockKeyhole size={36} />
        <h1>This workspace needs different access.</h1>
        <p>
          Your account belongs to the {portals[user.role].label.toLowerCase()}{' '}
          workspace.
        </p>
        <Link className="button primary" to={portalPath(user.role)}>
          Go to my workspace
        </Link>
      </div>
    );
  const config = portals[role];
  async function logout() {
    if (
      user?.isAnonymous &&
      !window.confirm(
        'Signing out removes access to your guest requests on this device. Save them to a citizen account first if you need to keep access. Sign out anyway?',
      )
    )
      return;
    if (
      user &&
      (await offlineDb.outbox.where('ownerId').equals(user.id).count()) > 0 &&
      !window.confirm(
        'Sign out and discard unsent updates stored on this device?',
      )
    )
      return;
    setSigningOut(true);
    setError('');
    try {
      if (user?.role === 'AMBULANCE') await crewLocation.stop().catch(() => {});
      await api('/auth/sign-out', { method: 'POST', body: '{}' });
      setUser(null);
      navigate('/login', { replace: true });
    } catch {
      setError('We could not sign you out. Please try again.');
      setSigningOut(false);
    }
  }
  const navigation = [
    commonNavigation[0],
    ...config.modules,
    commonNavigation[1],
  ];
  return (
    <div className={`workspace accent-${config.accent}`}>
      <button
        className={`sidebar-scrim ${mobile ? 'show' : ''}`}
        onClick={() => setMobile(false)}
        aria-label="Close navigation"
      />
      <aside className={`sidebar ${mobile ? 'open' : ''}`}>
        <Brand light />
        <div className="workspace-identity">
          <config.icon size={22} />
          <div>
            <strong>{config.label}</strong>
            <span>{config.short}</span>
          </div>
        </div>
        <span className="nav-label">WORKSPACE</span>
        <nav aria-label="Workspace navigation">
          {navigation.map((item) => (
            <NavLink
              key={item.path}
              to={`${portalPath(role)}${item.path ? `/${item.path}` : ''}`}
              end
            >
              <item.icon size={19} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="access-note">
            <ShieldCheck size={19} />
            <p>
              Your workspace.
              <br />
              <strong>Your role. Your access.</strong>
            </p>
          </div>
          <div className="sidebar-user">
            <span className="avatar">
              {user.name.slice(0, 1).toUpperCase()}
            </span>
            <div>
              <strong>{user.name}</strong>
              <span>{config.label}</span>
            </div>
            <button
              disabled={signingOut}
              onClick={() => void logout()}
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </aside>
      <div className="workspace-body">
        <header className="workspace-header">
          <button
            className="mobile-menu"
            onClick={() => setMobile((v) => !v)}
            aria-label={mobile ? 'Close navigation' : 'Open navigation'}
            aria-expanded={mobile}
          >
            {mobile ? <X /> : <Menu />}
          </button>
          <div className="breadcrumb">
            Workspace <span>/</span>
            <strong>
              {location.pathname.endsWith('/account')
                ? 'My account'
                : (config.modules.find((m) =>
                    location.pathname.endsWith(m.path),
                  )?.label ?? 'Overview')}
            </strong>
          </div>
          <div className="workspace-header-right">
            <span className="role-chip">
              <ShieldCheck size={15} />
              {config.label}
            </span>
            <Link
              className="header-avatar"
              to={`${portalPath(role)}/account`}
              aria-label="My account"
            >
              {user.name.slice(0, 1).toUpperCase()}
            </Link>
          </div>
        </header>
        <main className="workspace-main">
          <OfflineStatus />
          {role === 'AMBULANCE' && <CrewLocationStatus />}
          {error && (
            <div className="form-error workspace-error" role="alert">
              <CircleAlert size={20} />
              <span>{error}</span>
              <button onClick={() => setRetry((n) => n + 1)}>Try again</button>
            </div>
          )}
          {data ? (
            <Outlet context={{ role }} />
          ) : !error ? (
            <div className="loading-state" role="status">
              <span className="spinner" />
              Loading your workspace…
            </div>
          ) : null}
        </main>
        <footer className="workspace-footer">
          <span>RESQ Grid</span>
          <span>Connecting the journey to care.</span>
        </footer>
      </div>
    </div>
  );
}
export function Overview() {
  return <CareWorkspace />;
}
export function ModulePage() {
  const { user } = useSession();
  const location = useLocation();
  if (!user) return null;
  const config = portals[user.role];
  const module = config.modules.find((m) =>
    location.pathname.endsWith(`/${m.path}`),
  );
  if (!module) return <NotFound />;
  if (module.path === 'records') return <ReportsWorkspace />;
  if (module.path === 'care' || module.path === 'resources')
    return <HospitalWorkspace />;
  if (module.path === 'consultations') return <ConsultationWorkspace />;
  if (module.path === 'coverage') return <CoverageWorkspace />;
  if (module.path === 'team') return <TeamWorkspace />;
  if (module.path === 'planning') return <PlanningWorkspace />;
  if (module.path === 'map') return <MapWorkspace />;
  if (module.path !== 'records') return <CareWorkspace section={module.path} />;
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">{config.label.toUpperCase()}</span>
          <h1>{module.label}</h1>
          <p>Your dedicated space for {module.label.toLowerCase()}.</p>
        </div>
      </div>
      <section className="workspace-card module-empty">
        <span className="soon-badge">Coming soon</span>
        <div className="empty-state">
          <span className="empty-icon">
            <module.icon size={38} strokeWidth={1.3} />
          </span>
          <h2>{module.title}</h2>
          <p>{module.description}</p>
          <Link className="button secondary" to={portalPath(user.role)}>
            Back to overview
          </Link>
        </div>
      </section>
    </>
  );
}
export function AccountPage() {
  const { user, refresh } = useSession();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  if (!user) return null;
  if (user.isAnonymous)
    return (
      <section className="workspace-card settings-card">
        <h1>Your guest access</h1>
        <p>
          No email or password was needed for your SOS. This private browser
          session lasts up to 24 hours. Clearing cookies or signing out removes
          your access.
        </p>
        <Link className="button primary" to="/signup">
          Save my requests with a citizen account
        </Link>
        <Link className="text-link" to="/sos">
          Return to SOS
        </Link>
      </section>
    );
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice('');
    setError('');
    const result = NameSchema.safeParse(
      new FormData(event.currentTarget).get('name'),
    );
    if (!result.success) {
      setError(result.error.issues[0].message);
      return;
    }
    setBusy(true);
    try {
      await api('/auth/update-user', {
        method: 'POST',
        body: JSON.stringify({ name: result.data }),
      });
      await refresh();
      setNotice('Your profile has been updated.');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Your profile could not be updated.',
      );
    } finally {
      setBusy(false);
    }
  }
  async function revoke() {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await api('/auth/revoke-other-sessions', { method: 'POST', body: '{}' });
      setNotice(
        'Other sessions have been signed out. Your current session is still active.',
      );
    } catch {
      setError('We could not update your sessions. Please try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">PERSONAL SETTINGS</span>
          <h1>My account</h1>
          <p>Your details and the workspace you belong to.</p>
        </div>
      </div>
      <div className="settings-grid">
        <section className="workspace-card settings-card">
          <h2>Profile details</h2>
          <p>Keep your name up to date across your workspace.</p>
          <form onSubmit={save}>
            <label>
              Full name
              <input
                key={user.id}
                name="name"
                defaultValue={user.name}
                maxLength={80}
                autoComplete="name"
                required
              />
            </label>
            <label>
              Email address
              <input value={user.email} readOnly type="email" />
            </label>
            <p className="input-note">
              Email changes are managed by your organization.
            </p>
            <Button disabled={busy}>
              {busy ? 'Please wait…' : 'Save changes'}
            </Button>
          </form>
          {notice && (
            <div className="form-success" role="status">
              <CircleCheck size={18} />
              {notice}
            </div>
          )}
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
        </section>
        <div className="settings-side">
          {user.role === 'CITIZEN' && <ClaimInvite />}
          <section className="workspace-card settings-card">
            <span className="icon-tile">
              <ShieldCheck />
            </span>
            <h2>Workspace access</h2>
            <span className="role-chip">{portals[user.role].label}</span>
            <p>
              Your role determines which workspace and information you can
              access. Contact your organization if you need a different role.
            </p>
          </section>
          <section className="workspace-card settings-card">
            <h2>Active sessions</h2>
            <p>
              Using a shared device? You can sign out your other sessions while
              keeping this one open.
            </p>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void revoke()}
            >
              Sign out other sessions
            </Button>
          </section>
        </div>
      </div>
    </>
  );
}
export function NotFound() {
  return (
    <div className="center-state">
      <CircleAlert size={36} />
      <h1>That page isn't here.</h1>
      <p>Let's get you back to a familiar place.</p>
      <Link className="button primary" to="/">
        Back to home
      </Link>
    </div>
  );
}
