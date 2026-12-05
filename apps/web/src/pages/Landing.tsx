import { Link } from 'react-router';
import {
  Ambulance,
  Hospital,
  HeartPulse,
  Radio,
  ShieldCheck,
  Check,
  Activity,
  MapPin,
} from 'lucide-react';
import { Brand } from '../components/Brand';
import { useSession } from '../lib/session';
import { portalPath, portals } from '../data/portals';
export function Landing() {
  const { user } = useSession();
  return (
    <div className="landing">
      <header className="public-header">
        <Brand />
        <nav aria-label="Main navigation">
          <a href="#connected-care">How it connects</a>
          <Link
            className="text-link"
            to={user ? portalPath(user.role) : '/login'}
          >
            {user ? 'My workspace' : 'Sign in'}
          </Link>
          <Link
            className="button primary"
            to={user ? portalPath(user.role) : '/signup'}
          >
            {user ? 'Open workspace' : 'Create an account'}
          </Link>
        </nav>
      </header>
      <main>
        <section className="landing-hero">
          <div className="hero-copy">
            <div className="eyebrow">
              <span className="tiny-line" /> BETTER CONNECTED. BETTER PREPARED.
            </div>
            <h1>
              Every second.
              <br />
              <span>Everyone connected.</span>
            </h1>
            <p>
              Care starts with connection. RESQ Grid brings citizens, ambulance
              crews, hospitals, and response teams into one coordinated network.
            </p>
            <div className="hero-actions">
              <Link
                className="button primary"
                to={user ? portalPath(user.role) : '/signup'}
              >
                {user ? 'Go to my workspace' : 'Get started'}
              </Link>
              <a className="button secondary" href="#connected-care">
                Explore the network
              </a>
            </div>
            <div className="hero-note">
              <ShieldCheck size={18} />
              <span>Separate workspaces. Access built around your role.</span>
            </div>
          </div>
          <div
            className="network-art"
            aria-label="Citizens, ambulance crews, hospitals and command teams connected through RESQ Grid"
          >
            <div className="network-grid" />
            <div className="network-orbit orbit-one" />
            <div className="network-orbit orbit-two" />
            <div className="network-core">
              <Activity size={39} />
              <strong>RESQ GRID</strong>
              <span>One connected network</span>
            </div>
            <div className="network-node node-citizen">
              <HeartPulse />
              <span>Citizen & patient</span>
            </div>
            <div className="network-node node-ambulance">
              <Ambulance />
              <span>Ambulance crew</span>
            </div>
            <div className="network-node node-hospital">
              <Hospital />
              <span>Hospital team</span>
            </div>
            <div className="network-node node-command">
              <Radio />
              <span>Command center</span>
            </div>
            <span className="art-label">
              <MapPin size={14} /> Designed around the journey to care
            </span>
          </div>
        </section>
        <section id="connected-care" className="network-section">
          <div className="section-intro">
            <div>
              <div className="eyebrow">ONE NETWORK. FOUR PERSPECTIVES.</div>
              <h2>
                The right workspace.
                <br />
                For every part of the response.
              </h2>
            </div>
            <p>
              Sign in to the workspace your role belongs to. Your information
              and access stay specific to your part in the network.
            </p>
          </div>
          <div className="role-cards">
            {Object.values(portals).map((p) => (
              <article key={p.slug} className={`role-card accent-${p.accent}`}>
                <div className="icon-tile">
                  <p.icon size={24} />
                </div>
                <h3>{p.label}</h3>
                <p>{p.description}</p>
                <span>
                  <Check size={15} /> Role-specific access
                </span>
              </article>
            ))}
          </div>
        </section>
        <section className="join-banner">
          <div>
            <span className="eyebrow">YOUR CONNECTION TO CARE</span>
            <h2>
              A place for everyone.
              <br />A workspace made for you.
            </h2>
          </div>
          <Link
            className="button primary"
            to={user ? portalPath(user.role) : '/signup'}
          >
            {user ? 'Open my workspace' : 'Create your account'}
          </Link>
        </section>
      </main>
      <footer className="public-footer">
        <Brand />
        <p>Connecting the journey to care.</p>
        <Link to="/login">Team sign in</Link>
      </footer>
    </div>
  );
}
