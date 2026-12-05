import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  ReportDocumentSchema,
  ReportListSchema,
  type ReportDocument,
} from '@resq/shared';
import { api } from '../lib/api';
import { readReport } from '../lib/report-reader';
import { Button } from '../components/ui/button';
import { useSession } from '../lib/session';
export function ReportsWorkspace() {
  const { user } = useSession();
  const [text, setText] = useState(''),
    [title, setTitle] = useState('My lab report'),
    [consent, setConsent] = useState(false),
    [save, setSave] = useState(false);
  const [busy, setBusy] = useState(''),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [report, setReport] = useState<ReportDocument | null>(null);
  const [saved, setSaved] = useState<ReturnType<typeof ReportListSchema.parse>>(
    [],
  );
  const pending = useRef<AbortController | null>(null);
  const list = async () =>
    setSaved(ReportListSchema.parse(await api('/reports')));
  useEffect(() => {
    if (!user?.isAnonymous)
      void list().catch(() => setError('Saved reports could not be loaded.'));
    return () => pending.current?.abort();
  }, [user?.id, user?.isAnonymous]);
  if (user?.isAnonymous)
    return (
      <section className="workspace-card settings-card">
        <h1>Understand your reports</h1>
        <p>
          Save your guest requests to a citizen account before using private
          health records.
        </p>
        <Link to="/signup">Create my citizen account</Link>
      </section>
    );
  const resetResult = () => {
    setReport(null);
    setConsent(false);
    setNotice('');
    setError('');
  };
  async function upload(file: File) {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setBusy('Reading report…');
    resetResult();
    setText('');
    try {
      const result = await readReport(file, controller.signal, setBusy);
      if (!controller.signal.aborted) {
        setText(result);
        setTitle(file.name.slice(0, 120));
        setNotice(
          'Text is ready. Check names, decimal points, units and reference ranges against your original.',
        );
      }
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message);
    } finally {
      if (pending.current === controller) {
        setBusy('');
        pending.current = null;
      }
    }
  }
  async function analyze() {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setBusy('Preparing your explanation with local AI…');
    setError('');
    setNotice('');
    setReport(null);
    try {
      const raw = await api('/reports/analyze', {
        method: 'POST',
        body: JSON.stringify({ title, text, consent, save }),
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(100000),
        ]),
      });
      if (!controller.signal.aborted) {
        const result = ReportDocumentSchema.parse(raw);
        setReport(result);
        setNotice(
          result.id
            ? 'Saved privately to your account.'
            : 'Not saved. This explanation will disappear when you leave this page.',
        );
        if (result.id)
          await list().catch(() =>
            setError(
              'Explanation saved, but the saved-report list could not refresh.',
            ),
          );
      }
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message);
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy('');
      }
    }
  }
  async function open(id: string) {
    setError('');
    try {
      const result = ReportDocumentSchema.parse(await api(`/reports/${id}`));
      setReport(result);
      setText(result.text);
      setTitle(result.title);
      setConsent(false);
      setNotice('Viewing the saved explanation; no new AI analysis was run.');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function remove(id: string) {
    if (
      !window.confirm(
        'Permanently delete this saved report text and explanation from your account?',
      )
    )
      return;
    try {
      await api(`/reports/${id}`, { method: 'DELETE' });
      if (report?.id === id) {
        setReport(null);
        setText('');
        setConsent(false);
      }
      await list();
      setNotice('Saved report deleted.');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">YOUR HEALTH RECORDS</span>
          <h1>Understand your lab report.</h1>
          <p>
            Read the results in plain language, with the original evidence
            beside each explanation.
          </p>
        </div>
      </div>
      <section className="workspace-card settings-card">
        <h2>Read, review, then explain</h2>
        <p>
          English lab reports: PDF, PNG, JPEG or text, up to 5 MB and 5 pages.
          Photos and scanned PDFs use text recognition on this device. Imaging
          and narrative reports are not interpreted.
        </p>
        <label>
          Choose a report
          <input
            type="file"
            accept="application/pdf,image/png,image/jpeg,text/plain,.pdf,.png,.jpg,.jpeg,.txt"
            disabled={!!busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void upload(file);
              e.target.value = '';
            }}
          />
        </label>
        <label>
          Report title
          <input
            maxLength={120}
            value={title}
            disabled={!!busy}
            onChange={(e) => {
              setTitle(e.target.value);
              resetResult();
            }}
          />
        </label>
        <label>
          Review or paste report text
          <textarea
            rows={10}
            maxLength={12000}
            value={text}
            disabled={!!busy}
            onChange={(e) => {
              setText(e.target.value);
              resetResult();
            }}
            placeholder="Paste the test names, results, units and reference ranges printed on your report."
          />
        </label>
        <p className="input-note">
          {text.length}/12,000 characters. Correct recognition errors before
          continuing. Remove identifiers you do not need.
        </p>
        <label className="checkbox-field">
          <input
            type="checkbox"
            checked={consent}
            disabled={!!busy}
            onChange={(e) => setConsent(e.target.checked)}
          />
          I checked the text and agree to send it to RESQ Grid’s local AI on
          this Mac for explanation.
        </label>
        <label className="checkbox-field">
          <input
            type="checkbox"
            checked={save}
            disabled={!!busy}
            onChange={(e) => setSave(e.target.checked)}
          />
          Save the reviewed text and explanation privately to my account.
        </label>
        <p className="input-note">
          Files are read in your browser. Only reviewed text is sent to this
          Mac. No paid or cloud AI is used. Original files are not stored. Saved
          text uses the local database and is not end-to-end encrypted; anyone
          administering this Mac/database may access it. Health reports are
          excluded from offline account storage.
        </p>
        <Button
          disabled={
            !!busy || !consent || text.trim().length < 30 || !title.trim()
          }
          onClick={() => void analyze()}
        >
          Explain my report
        </Button>
        {busy && (
          <>
            <p role="status">{busy}</p>
            <Button
              variant="outline"
              onClick={() => {
                pending.current?.abort();
                pending.current = null;
                setBusy('');
                setNotice(
                  'Stopped waiting. If saving was selected, refresh saved reports before retrying: a server request already received may finish.',
                );
              }}
            >
              Cancel
            </Button>
          </>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
      </section>
      {report && (
        <section
          className="workspace-card settings-card"
          aria-label="Report explanation"
        >
          <h2>{report.title}</h2>
          <p>
            Prepared {new Date(report.analysis.analyzedAt).toLocaleString()} ·
            Local model: {report.analysis.model}
          </p>
          <p>
            This explains report entries; it does not diagnose you or recommend
            medicines. Discuss the original report with your clinician. Do not
            delay urgent care because a result appears within range.
          </p>
          {report.analysis.findings.map((f, i) => (
            <article key={i} className="workspace-card settings-card">
              <h3>
                {f.test}: {f.value} {f.unit}
              </h3>
              <p>
                <strong>
                  {
                    {
                      ABOVE: 'Above the printed range',
                      BELOW: 'Below the printed range',
                      WITHIN: 'Within the printed range',
                      NOT_COMPARED: 'Needs manual review',
                    }[f.comparison]
                  }
                </strong>{' '}
                · Report reference: {f.reference ?? 'Not provided'}
              </p>
              <p>{f.explanation}</p>
              <details>
                <summary>Check the original evidence</summary>
                <blockquote style={{ whiteSpace: 'pre-wrap' }}>
                  {f.quote}
                </blockquote>
              </details>
              <p>
                <strong>Ask your clinician:</strong> {f.question}
              </p>
              <a href={f.sourceUrl} target="_blank" rel="noreferrer">
                Learn about this test on MedlinePlus
              </a>
            </article>
          ))}
          <h3>What this explanation may miss</h3>
          <ul>
            {report.analysis.limitations.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <a
            href="https://medlineplus.gov/lab-tests/how-to-understand-your-lab-results/"
            target="_blank"
            rel="noreferrer"
          >
            How to understand laboratory reference ranges
          </a>
        </section>
      )}
      <section className="workspace-card settings-card">
        <h2>My saved reports</h2>
        <Button
          disabled={!!busy}
          variant="outline"
          onClick={() =>
            void list().catch(() =>
              setError('Saved reports could not be refreshed.'),
            )
          }
        >
          Refresh saved reports
        </Button>
        <p>
          Only your signed-in account can retrieve these through RESQ Grid. Up
          to 50 most recent reports are listed.
        </p>
        {!saved.length ? (
          <p>No reports saved.</p>
        ) : (
          <ul>
            {saved.map((r) => (
              <li key={r.id}>
                <Button
                  disabled={!!busy}
                  variant="outline"
                  onClick={() => void open(r.id)}
                >
                  {r.title} · {new Date(r.createdAt).toLocaleDateString()}
                </Button>{' '}
                <Button
                  disabled={!!busy}
                  variant="outline"
                  onClick={() => void remove(r.id)}
                >
                  Delete {r.title}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
