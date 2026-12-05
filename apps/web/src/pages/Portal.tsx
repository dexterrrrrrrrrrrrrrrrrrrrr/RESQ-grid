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
  Radio,
  Plus,
  UserRound,
  ClipboardList,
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
import { api, HttpError } from '../lib/api';
import { commonNavigation, portals, portalPath } from '../data/portals';

export function PortalLayout() {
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
      .catch((err) => {
        if (controller.signal.aborted) return;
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
    setSigningOut(true);
    setError('');
    try {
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
              {config.modules.some((m) => m.path === item.path) && (
                <small>Soon</small>
              )}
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
  const { user } = useSession();
  if (!user) return null;
  const config = portals[user.role];
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">{config.short.toUpperCase()}</span>
          <h1>
            Hello, {user.name.split(' ')[0]}
            <span className="greeting-dot">.</span>
          </h1>
          <p>Welcome to your {config.label.toLowerCase()} workspace.</p>
        </div>
        <span className="account-ready">
          <CircleCheck size={16} /> Account connected
        </span>
      </div>
      <section className="workspace-hero">
        <div>
          <span className="eyebrow">YOUR PART IN THE NETWORK</span>
          <h2>{config.title}</h2>
          <p>{config.description}</p>
          <Link
            className="button hero-button"
            to={`${portalPath(user.role)}/account`}
          >
            Manage my account
          </Link>
        </div>
        <div className="workspace-hero-art" aria-hidden="true">
          <div className="hero-ring" />
          <config.icon size={76} strokeWidth={1.1} />
          <Plus className="float-plus" size={24} />
          <Radio className="float-radio" size={24} />
        </div>
      </section>
      <div className="overview-grid">
        <section className="workspace-card response-card">
          <div className="card-heading">
            <h2>
              {user.role === 'CITIZEN'
                ? 'Your requests'
                : user.role === 'AMBULANCE'
                  ? 'Your assignments'
                  : user.role === 'HOSPITAL'
                    ? 'Incoming patients'
                    : 'Incident overview'}
            </h2>
            <span className="soon-badge">Coming soon</span>
          </div>
          <div className="empty-state">
            <span className="empty-icon">
              <ClipboardList size={32} strokeWidth={1.5} />
            </span>
            <h3>
              {user.role === 'CITIZEN'
                ? 'Your response journey starts here'
                : 'Your coordination view is getting ready'}
            </h3>
            <p>{config.modules[0].description}</p>
            <Link
              className="subtle-link"
              to={`${portalPath(user.role)}/${config.modules[0].path}`}
            >
              View {config.modules[0].label.toLowerCase()}
            </Link>
          </div>
        </section>
        <section className="workspace-card account-summary">
          <div className="card-heading">
            <h2>Your account</h2>
            <UserRound size={20} />
          </div>
          <div className="account-summary-person">
            <span className="profile-avatar">
              {user.name.slice(0, 1).toUpperCase()}
            </span>
            <h3>{user.name}</h3>
            <p>{user.email}</p>
            <span className="role-chip">{config.label}</span>
          </div>
          <div className="security-summary">
            <ShieldCheck size={20} />
            <div>
              <strong>Role-protected access</strong>
              <p>Your workspace is linked to your account.</p>
            </div>
          </div>
          <Link
            className="button secondary full-width"
            to={`${portalPath(user.role)}/account`}
          >
            View my account
          </Link>
        </section>
      </div>
      <section className="workspace-card connected-strip">
        <div className="strip-icons">
          {Object.values(portals).map((p) => (
            <p.icon key={p.slug} size={21} />
          ))}
        </div>
        <div>
          <h3>Care takes a connected team.</h3>
          <p>
            Citizens, ambulance crews, hospitals, and command teams. One shared
            purpose.
          </p>
        </div>
      </section>
    </>
  );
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
