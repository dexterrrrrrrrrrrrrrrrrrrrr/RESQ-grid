import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import {
  Eye,
  EyeOff,
  ShieldCheck,
  HeartPulse,
  Ambulance,
  Hospital,
  Radio,
  CircleAlert,
} from 'lucide-react';
import {
  LoginSchema,
  RegistrationSchema,
  PublicUserSchema,
} from '@resq/shared';
import { Brand } from '../components/Brand';
import { Button } from '../components/ui/button';
import { useSession } from '../lib/session';
import { api } from '../lib/api';
import { portalPath } from '../data/portals';
export function AuthPage({ signup = false }: { signup?: boolean }) {
  const { user, setUser } = useSession();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  if (user && !user.isAnonymous)
    return <Navigate to={portalPath(user.role)} replace />;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const form = new FormData(event.currentTarget);
    const parsed = (signup ? RegistrationSchema : LoginSchema).safeParse(
      Object.fromEntries(form),
    );
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setBusy(true);
    try {
      const data = await api<{ user: unknown }>(
        signup ? '/auth/sign-up/email' : '/auth/sign-in/email',
        { method: 'POST', body: JSON.stringify(parsed.data) },
      );
      const nextUser = PublicUserSchema.parse(data.user);
      setUser(nextUser);
      navigate(portalPath(nextUser.role), { replace: true });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to sign in. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-page">
      <aside className="auth-story">
        <Brand light />
        <div className="auth-story-copy">
          <span className="eyebrow">CONNECTED CARE STARTS HERE</span>
          <h1>
            Different roles.
            <br />
            One shared purpose.
          </h1>
          <p>
            People, response teams, and hospitals.
            <br />
            Working toward the same thing: better care.
          </p>
          <div className="story-network">
            {[HeartPulse, Ambulance, Hospital, Radio].map((Icon, index) => (
              <span key={index}>
                <Icon size={27} />
              </span>
            ))}
          </div>
        </div>
        <p className="auth-story-foot">
          <ShieldCheck size={18} /> Access designed around your role.
        </p>
      </aside>
      <main className="auth-main">
        <div className="auth-top">
          <Link to="/">Back to RESQ Grid</Link>
          <span>
            {signup ? 'Already connected?' : 'New to RESQ Grid?'}{' '}
            <Link to={signup ? '/login' : '/signup'}>
              {signup ? 'Sign in' : 'Create account'}
            </Link>
          </span>
        </div>
        <div className="auth-form-wrap">
          <div className="mobile-brand">
            <Brand />
          </div>
          <span className="eyebrow">
            {signup ? 'JOIN THE NETWORK' : 'WELCOME BACK'}
          </span>
          <h2>
            {signup ? 'Your connection to care.' : 'Good to see you again.'}
          </h2>
          <p>
            {signup
              ? 'Create your citizen account to get started.'
              : 'Sign in to continue to your workspace.'}
          </p>
          {user?.isAnonymous && (
            <p className="input-note">
              Your guest requests will move into a citizen account when you sign
              up or sign in here. Signing into staff does not transfer citizen
              history.
            </p>
          )}
          <Link className="text-link" to="/sos">
            Need help now? Open SOS without an account
          </Link>
          <form onSubmit={submit} noValidate>
            {signup && (
              <label>
                Full name
                <input
                  name="name"
                  autoComplete="name"
                  maxLength={80}
                  required
                  placeholder="Your full name"
                />
              </label>
            )}
            <label>
              Email address
              <input
                name="email"
                type="email"
                autoComplete="email"
                maxLength={254}
                required
                placeholder="you@example.com"
              />
            </label>
            <label>
              Password
              <span className="password-field">
                <input
                  name="password"
                  type={show ? 'text' : 'password'}
                  autoComplete={signup ? 'new-password' : 'current-password'}
                  maxLength={128}
                  minLength={signup ? 12 : undefined}
                  required
                  placeholder={
                    signup ? 'At least 12 characters' : 'Enter your password'
                  }
                />
                <button
                  type="button"
                  onClick={() => setShow((v) => !v)}
                  aria-label={show ? 'Hide password' : 'Show password'}
                >
                  {show ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </span>
            </label>
            {signup && (
              <p className="input-note">
                Use at least 12 characters. Team accounts are provided by your
                organization.
              </p>
            )}
            {error && (
              <div className="form-error" role="alert">
                <CircleAlert size={18} />
                {error}
              </div>
            )}
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}
            </Button>
          </form>
          <div className="auth-helper">
            <ShieldCheck size={20} />
            <p>
              {signup
                ? 'Public registration creates a citizen account. Professional workspace access is managed by your organization.'
                : 'Ambulance, hospital, and command teams: use the account provided by your organization.'}
            </p>
          </div>
          <p className="auth-small">
            {signup ? 'Already have an account?' : 'Need a citizen account?'}{' '}
            <Link to={signup ? '/login' : '/signup'}>
              {signup ? 'Sign in' : 'Create an account'}
            </Link>
          </p>
        </div>
        <p className="auth-bottom">
          RESQ Grid · Connecting the journey to care
        </p>
      </main>
    </div>
  );
}
