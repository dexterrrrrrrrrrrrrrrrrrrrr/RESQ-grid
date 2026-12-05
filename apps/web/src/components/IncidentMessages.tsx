import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  IncidentMessageSchema,
  MessagePageSchema,
  type IncidentMessage,
} from '@resq/shared';
import { api, HttpError, NetworkError } from '../lib/api';
import { Button } from './ui/button';
const labels = {
  CITIZEN: 'Citizen',
  COMMAND: 'Command center',
  AMBULANCE: 'Ambulance crew',
  HOSPITAL: 'Hospital team',
};
function mergeMessages(
  current: IncidentMessage[],
  incoming: IncidentMessage[],
) {
  const rows = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) rows.set(message.id, message);
  return [...rows.values()].sort(
    (a, b) =>
      a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}
export function IncidentMessages({
  incidentId,
  closed,
}: {
  incidentId: string;
  closed: boolean;
}) {
  const [messages, setMessages] = useState<IncidentMessage[]>([]);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [acknowledging, setAcknowledging] = useState<string | null>(null);
  const acknowledgementRequest = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [sendError, setSendError] = useState('');
  const [notice, setNotice] = useState('');
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [olderBusy, setOlderBusy] = useState(false);
  const historyLoaded = useRef(false);
  const retry = useRef<{ body: string; clientKey: string } | null>(null);
  const sending = useRef<AbortController | null>(null);
  const olderRequest = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    let pending: AbortController | undefined;
    const load = async () => {
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      try {
        const page = MessagePageSchema.parse(
          await api(`/incidents/${incidentId}/messages`, {
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(8000),
            ]),
          }),
        );
        if (controller.signal.aborted || !mounted.current) return;
        setMessages((current) => mergeMessages(current, page.messages));
        if (!historyLoaded.current) setNextBefore(page.nextBefore);
        setLoadError('');
      } catch (error) {
        if (controller.signal.aborted || !mounted.current) return;
        if (
          error instanceof HttpError &&
          [401, 403, 404].includes(error.status)
        )
          setMessages([]);
        setLoadError((error as Error).message);
      } finally {
        if (!controller.signal.aborted && mounted.current) setLoading(false);
      }
    };
    const changed = (event: Event) => {
      if ((event as CustomEvent<string>).detail === incidentId) void load();
    };
    void load();
    const timer = setInterval(() => void load(), 15000);
    window.addEventListener('resq-incident-update', changed);
    window.addEventListener('focus', load);
    return () => {
      mounted.current = false;
      pending?.abort();
      sending.current?.abort();
      acknowledgementRequest.current?.abort();
      olderRequest.current?.abort();
      clearInterval(timer);
      window.removeEventListener('resq-incident-update', changed);
      window.removeEventListener('focus', load);
    };
  }, [incidentId]);
  async function loadOlder() {
    if (!nextBefore || olderBusy) return;
    setOlderBusy(true);
    const controller = new AbortController();
    olderRequest.current = controller;
    try {
      const page = MessagePageSchema.parse(
        await api(`/incidents/${incidentId}/messages?before=${nextBefore}`, {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(8000),
          ]),
        }),
      );
      if (controller.signal.aborted) return;
      historyLoaded.current = true;
      setMessages((current) => mergeMessages(current, page.messages));
      setNextBefore(page.nextBefore);
      setLoadError('');
    } catch (error) {
      if (!controller.signal.aborted) {
        if (
          error instanceof HttpError &&
          [401, 403, 404].includes(error.status)
        ) {
          setMessages([]);
          setNextBefore(null);
        }
        setLoadError((error as Error).message);
      }
    } finally {
      if (!controller.signal.aborted) setOlderBusy(false);
    }
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    const text = body.trim();
    if (!text || busy || closed) return;
    if (retry.current?.body !== text)
      retry.current = { body: text, clientKey: crypto.randomUUID() };
    const controller = new AbortController();
    sending.current = controller;
    setBusy(true);
    setSendError('');
    setNotice('');
    try {
      const message = IncidentMessageSchema.parse(
        await api(`/incidents/${incidentId}/messages`, {
          method: 'POST',
          body: JSON.stringify(retry.current),
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(10000),
          ]),
        }),
      );
      if (controller.signal.aborted) return;
      setMessages((current) => mergeMessages(current, [message]));
      setBody('');
      retry.current = null;
      setNotice(
        'Saved to this request. Look for an explicit acknowledgement from the receiving team.',
      );
    } catch (error) {
      if (!controller.signal.aborted)
        setSendError(
          error instanceof NetworkError ||
            (error instanceof DOMException &&
              ['TimeoutError', 'AbortError'].includes(error.name))
            ? 'Delivery is unconfirmed. Your text is still here; retrying unchanged text uses the same message reference.'
            : (error as Error).message,
        );
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  async function acknowledge(id: string) {
    if (closed || acknowledgementRequest.current) return;
    const controller = new AbortController();
    acknowledgementRequest.current = controller;
    setAcknowledging(id);
    setSendError('');
    setNotice('');
    try {
      const message = IncidentMessageSchema.parse(
        await api(`/incidents/${incidentId}/messages/${id}/acknowledge`, {
          method: 'POST',
          body: '{}',
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(10000),
          ]),
        }),
      );
      if (controller.signal.aborted || !mounted.current) return;
      setMessages((current) => mergeMessages(current, [message]));
      setNotice(
        'Your acknowledgement was saved. It confirms receipt, not that an action is complete.',
      );
    } catch (error) {
      if (!controller.signal.aborted && mounted.current)
        setSendError(
          `Acknowledgement is unconfirmed. You can safely retry. ${(error as Error).message}`,
        );
    } finally {
      if (acknowledgementRequest.current === controller) {
        acknowledgementRequest.current = null;
        if (mounted.current) setAcknowledging(null);
      }
    }
  }
  return (
    <section
      className="workspace-card settings-card"
      aria-label="Response messages"
    >
      <h3>Response messages</h3>
      <p>
        Visible to you, the command center and the crew/hospital assigned to
        this request. Send practical details such as access directions. This
        does not replace calling emergency services. Use “Confirm I've read” to
        explicitly acknowledge another person's message. Opening the page never
        sends a read receipt. Confirmation does not mean an instruction has been
        carried out.
      </p>
      {loadError && (
        <p className="form-error" role="alert">
          Messages may be out of date: {loadError}
        </p>
      )}
      {nextBefore && (
        <Button
          variant="outline"
          disabled={olderBusy}
          onClick={() => void loadOlder()}
        >
          {olderBusy ? 'Loading…' : 'Load earlier messages'}
        </Button>
      )}
      {loading ? (
        <p role="status">Loading messages…</p>
      ) : !messages.length ? (
        <p>
          {loadError
            ? 'Message history is unavailable.'
            : 'No messages have been received for this request.'}
        </p>
      ) : (
        <ol className="sos-timeline">
          {messages.map((message) => (
            <li key={message.id}>
              <strong>
                {message.senderName} · {labels[message.senderRole]}
              </strong>
              <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {message.body}
              </p>
              <time dateTime={message.createdAt}>
                {new Date(message.createdAt).toLocaleString()}
              </time>
              {message.acknowledgements.length ? (
                <ul aria-label="Confirmed readers">
                  {message.acknowledgements.map((a, index) => (
                    <li key={index}>
                      Confirmed by {a.name} · {labels[a.role]} ·{' '}
                      <time dateTime={a.at}>
                        {new Date(a.at).toLocaleString()}
                      </time>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No one has confirmed reading this message yet.</p>
              )}
              {message.acknowledgedByMe ? (
                <p>You confirmed reading this message.</p>
              ) : !message.isOwn && !closed ? (
                <Button
                  variant="outline"
                  disabled={acknowledging !== null}
                  onClick={() => void acknowledge(message.id)}
                >
                  {acknowledging === message.id
                    ? 'Confirming…'
                    : "Confirm I've read"}
                </Button>
              ) : null}
            </li>
          ))}
        </ol>
      )}
      {closed ? (
        <p>This response is closed. Messages are read-only.</p>
      ) : (
        <form onSubmit={(event) => void send(event)}>
          <label>
            Message to the response team
            <textarea
              value={body}
              disabled={busy}
              maxLength={1000}
              onChange={(event) => {
                setBody(event.target.value);
                setNotice('');
              }}
              rows={3}
              required
            />
          </label>
          <p className="input-note">
            {body.length}/1000 characters. Text is sent only when you select
            Send. Unsent text stays only on this page and is not saved offline.
          </p>
          <Button disabled={busy || !body.trim()}>
            {busy ? 'Sending…' : 'Send message'}
          </Button>
        </form>
      )}
      {sendError && (
        <p className="form-error" role="alert">
          {sendError}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
