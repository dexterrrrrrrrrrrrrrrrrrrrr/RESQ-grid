import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { InviteInputSchema } from '@resq/shared';
import { api } from '../lib/api';
import { useSession } from '../lib/session';
import { Button } from '../components/ui/button';
type Invite = {
  id: string;
  email: string;
  role: string;
  expiresAt: string;
  usedAt: string | null;
};
export function TeamWorkspace() {
  const [invites, setInvites] = useState<Invite[]>([]),
    [code, setCode] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    void api<Invite[]>('/team')
      .then(setInvites)
      .catch((e) => setError(e.message));
  }, []);
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">TEAM ACCESS</span>
          <h1>Connect your response team.</h1>
          <p>
            Invite real hospital and ambulance teammates to their own workspace.
          </p>
        </div>
      </div>
      <section className="workspace-card settings-card">
        <h2>Create an invitation</h2>
        <p>
          Codes expire after 24 hours and work once, with the invited email.
          Share the code privately with your teammate; no email is sent
          automatically.
        </p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            setCode('');
            const f = new FormData(e.currentTarget);
            try {
              const body = InviteInputSchema.parse({
                email: f.get('email'),
                role: f.get('role'),
              });
              const result = await api<{ code: string }>('/team/invite', {
                method: 'POST',
                body: JSON.stringify(body),
              });
              setCode(result.code);
              setInvites(await api('/team'));
            } catch (e) {
              setError(
                e instanceof Error ? e.message : 'Could not create invitation.',
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Teammate email
            <input type="email" name="email" required />
          </label>
          <label>
            Workspace
            <select name="role">
              <option value="AMBULANCE">Ambulance crew</option>
              <option value="HOSPITAL">Hospital team</option>
            </select>
          </label>
          <Button disabled={busy}>Create invitation</Button>
        </form>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        {code && (
          <div className="form-success">
            <label>
              Copy this private code now
              <input readOnly value={code} onFocus={(e) => e.target.select()} />
            </label>
            <p>
              Your teammate signs up with their invited email, then enters this
              code in My account. The code is displayed only here.
            </p>
          </div>
        )}
      </section>
      <section className="workspace-card settings-card">
        <h2>Recent invitations</h2>
        {invites.length === 0 && <p>No invitations yet.</p>}
        {invites.map((i) => (
          <p key={i.id}>
            {i.email} · {i.role.toLowerCase()} ·{' '}
            {i.usedAt
              ? 'Accepted'
              : new Date(i.expiresAt).getTime() < Date.now()
                ? 'Expired'
                : 'Awaiting acceptance'}
          </p>
        ))}
      </section>
    </>
  );
}
export function ClaimInvite() {
  const { setUser } = useSession();
  const navigate = useNavigate();
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  return (
    <section className="workspace-card settings-card">
      <h2>Join your response team</h2>
      <p>
        Use the invitation sent by your command center. You will sign in again
        to open your new workspace.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            await api('/team/claim', {
              method: 'POST',
              body: JSON.stringify({
                code: new FormData(e.currentTarget).get('code'),
              }),
            });
            setUser(null);
            navigate('/login', { replace: true });
          } catch (e) {
            setError(
              e instanceof Error ? e.message : 'Could not accept invitation.',
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Private invitation code
          <input
            name="code"
            autoComplete="off"
            required
            minLength={20}
            maxLength={100}
          />
        </label>
        <Button disabled={busy}>Accept invitation</Button>
      </form>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
