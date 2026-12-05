import { useEffect, useRef, useState } from 'react';
import { HandoverIssuedSchema, HandoverCodeSchema } from '@resq/shared';
import { api } from '../lib/api';
import { Button } from './ui/button';
export function IssueHandover({ incidentId }: { incidentId: string }) {
  const [issued, setIssued] = useState<{
    code: string;
    expiresAt: string;
    image: string;
  } | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  async function issue() {
    setBusy(true);
    setError('');
    setIssued(null);
    try {
      const data = HandoverIssuedSchema.parse(
        await api(`/incidents/${incidentId}/handover-token`, {
          method: 'POST',
          body: '{}',
        }),
      );
      const QR = await import('qrcode');
      setIssued({
        ...data,
        image: await QR.toDataURL(data.code, {
          width: 240,
          margin: 2,
          errorCorrectionLevel: 'M',
        }),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create code.');
    } finally {
      setBusy(false);
    }
  }
  const remaining = issued
    ? Math.max(
        0,
        Math.ceil((new Date(issued.expiresAt).getTime() - now) / 1000),
      )
    : 0;
  return (
    <section className="qr-handover">
      <h3>Secure hospital handover</h3>
      <p>
        The receiving hospital scans this code after you mark arrival. It
        confirms receipt; admission remains a separate hospital action.
      </p>
      <Button
        type="button"
        variant="outline"
        disabled={busy}
        onClick={() => void issue()}
      >
        {busy ? 'Creating…' : 'Create new handover QR'}
      </Button>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {issued && remaining > 0 ? (
        <div>
          <img
            src={issued.image}
            width={240}
            height={240}
            alt="Single-use hospital handover QR"
          />
          <p>
            Expires in {Math.floor(remaining / 60)}:
            {String(remaining % 60).padStart(2, '0')}. A new code replaces the
            previous one.
          </p>
          <label>
            Or copy this code
            <input
              readOnly
              value={issued.code}
              onFocus={(e) => e.currentTarget.select()}
            />
          </label>
        </div>
      ) : (
        issued && <p role="status">Code expired. Create a new one.</p>
      )}
    </section>
  );
}
export function ReceiveHandover({
  onReceived,
}: {
  onReceived: () => Promise<void>;
}) {
  const [code, setCode] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [scanning, setScanning] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!scanning) return;
    let active = true;
    let controls: { stop: () => void } | undefined;
    void import('@zxing/browser')
      .then(async ({ BrowserQRCodeReader }) => {
        const reader = new BrowserQRCodeReader();
        const c = await reader.decodeFromConstraints(
          { video: { facingMode: 'environment' }, audio: false },
          video.current!,
          (result) => {
            if (!active || !result) return;
            const parsed = HandoverCodeSchema.safeParse({
              code: result.getText(),
            });
            if (!parsed.success) {
              setMessage('This is not a RESQ handover QR.');
              return;
            }
            setCode(parsed.data.code);
            setMessage('Code scanned. Confirm receipt below.');
            setScanning(false);
          },
        );
        controls = c;
        if (!active) c.stop();
      })
      .catch(() => {
        if (active) {
          setMessage(
            'Camera could not start. Allow camera access or paste the crew’s code.',
          );
          setScanning(false);
        }
      });
    return () => {
      active = false;
      controls?.stop();
    };
  }, [scanning]);
  async function receive(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const data = await api<{ incidentId: string }>(
        '/hospital/handover/receive',
        { method: 'POST', body: JSON.stringify({ code }) },
      );
      setCode('');
      setMessage(
        `Handover acknowledged for journey ${data.incidentId.slice(0, 8)}. Review notes and complete admission separately.`,
      );
      await onReceived();
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : 'Could not acknowledge handover.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="workspace-card settings-card">
      <h2>Receive crew handover</h2>
      <p>
        Only codes for patients assigned to your hospital can be received. The
        crew must have marked arrival.
      </p>
      <Button
        type="button"
        variant="outline"
        onClick={() => setScanning((v) => !v)}
      >
        {scanning ? 'Stop camera' : 'Scan QR with camera'}
      </Button>
      {scanning && (
        <video
          ref={video}
          autoPlay
          muted
          playsInline
          className="handover-video"
        />
      )}
      <form onSubmit={receive}>
        <label>
          Scanned or pasted handover code
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            maxLength={100}
            autoComplete="off"
            required
          />
        </label>
        <Button disabled={busy || !code}>
          {busy ? 'Confirming…' : 'Acknowledge handover'}
        </Button>
      </form>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
