import { useState } from 'react';
import { type Incident, ClinicalRequirementSchema } from '@resq/shared';
import { api } from '../lib/api';
import { Button } from './ui/button';
export function RequirementEditor({
  incident,
  refresh,
}: {
  incident: Incident;
  refresh: () => Promise<void>;
}) {
  const [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
  return (
    <section>
      <h3>Dispatch requirements</h3>
      <p>
        Set by the coordinator from the reported situation. These are
        operational routing requirements.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const f = new FormData(e.currentTarget);
          try {
            const data = ClinicalRequirementSchema.parse({
              priority: Number(f.get('priority')),
              requirement: f.get('requirement'),
            });
            await api(`/incidents/${incident.id}/requirements`, {
              method: 'POST',
              body: JSON.stringify(data),
            });
            await refresh();
            setMessage('Dispatch requirements updated.');
          } catch (e) {
            setMessage(e instanceof Error ? e.message : 'Could not update.');
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Urgency
          <select name="priority" defaultValue={incident.priority}>
            <option value="1">1 · Standard</option>
            <option value="2">2 · Urgent</option>
            <option value="3">3 · Highest</option>
          </select>
        </label>
        <label>
          Hospital capability
          <select name="requirement" defaultValue={incident.requirement}>
            {['GENERAL', 'TRAUMA', 'CARDIAC', 'STROKE', 'PEDIATRIC'].map(
              (s) => (
                <option key={s}>{s}</option>
              ),
            )}
          </select>
        </label>
        <Button disabled={busy}>Save requirements</Button>
      </form>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
