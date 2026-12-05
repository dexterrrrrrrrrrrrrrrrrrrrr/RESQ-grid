import { useEffect, useRef, useState } from 'react';
import {
  SosLanguages,
  SosLanguageSchema,
  SosTranslationSchema,
  type SosLanguage,
} from '@resq/shared';
import { api } from '../lib/api';
import { Button } from './ui/button';
export interface SosText {
  description: string;
  sourceLanguage: SosLanguage;
  englishTranslation: string | null;
}
export const emptySosText: SosText = {
  description: '',
  sourceLanguage: 'en-IN',
  englishTranslation: null,
};
export const sosCopy = {
  'en-IN': {
    details: 'What happened? (optional)',
    send: 'Send SOS',
    location: 'Use my current location',
    translate: 'Prepare English translation',
  },
  'hi-IN': {
    details: 'क्या हुआ? (वैकल्पिक)',
    send: 'SOS भेजें',
    location: 'मेरी वर्तमान लोकेशन इस्तेमाल करें',
    translate: 'अंग्रेज़ी अनुवाद तैयार करें',
  },
  'kn-IN': {
    details: 'ಏನಾಯಿತು? (ಐಚ್ಛಿಕ)',
    send: 'SOS ಕಳುಹಿಸಿ',
    location: 'ನನ್ನ ಪ್ರಸ್ತುತ ಸ್ಥಳ ಬಳಸಿ',
    translate: 'ಇಂಗ್ಲಿಷ್ ಅನುವಾದ ತಯಾರಿಸಿ',
  },
};
export function SosDetails({
  value,
  onChange,
  prepareSession,
  disabled = false,
}: {
  value: SosText;
  onChange: (value: SosText) => void;
  prepareSession?: () => Promise<unknown>;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const { description, sourceLanguage } = value;
  useEffect(() => {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setDraft('');
    setError('');
    return () => {
      request.current?.abort();
    };
  }, [description, sourceLanguage]);
  async function translate() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    setDraft('');
    onChange({ ...value, englishTranslation: null });
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      await prepareSession?.();
      if (controller.signal.aborted) return;
      const result = SosTranslationSchema.parse(
        await api('/sos/translate', {
          method: 'POST',
          body: JSON.stringify({ text: description, language: sourceLanguage }),
          signal: controller.signal,
        }),
      );
      if (!controller.signal.aborted) setDraft(result.english);
    } catch (e) {
      if (request.current === controller)
        setError(
          controller.signal.aborted
            ? 'Translation stopped. Your original SOS is still available.'
            : (e as Error).message,
        );
    } finally {
      clearTimeout(timer);
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }
  function change(next: SosText) {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setDraft('');
    setError('');
    onChange({ ...next, englishTranslation: null });
  }
  return (
    <section className="sos-details" aria-label="SOS language and details">
      <label>
        Message language / भाषा / ಭಾಷೆ
        <select
          disabled={disabled}
          value={sourceLanguage}
          onChange={(e) =>
            change({
              ...value,
              sourceLanguage: SosLanguageSchema.parse(e.target.value),
            })
          }
        >
          {Object.entries(SosLanguages).map(([code, label]) => (
            <option value={code} key={code}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label lang={sourceLanguage}>
        {sosCopy[sourceLanguage].details}
        <textarea
          name="description"
          lang={sourceLanguage}
          value={description}
          onChange={(e) => change({ ...value, description: e.target.value })}
          disabled={disabled}
          maxLength={500}
          rows={3}
        />
      </label>
      <p className="input-note">
        Your original message is always sent unchanged. Voice input uses this
        language; browser support varies. Translation is optional and never
        delays sending the original SOS.
      </p>
      {sourceLanguage !== 'en-IN' && (
        <>
          <Button
            type="button"
            variant="outline"
            disabled={disabled || busy || description.trim().length < 5}
            onClick={() => void translate()}
          >
            {busy
              ? 'Preparing translation…'
              : sosCopy[sourceLanguage].translate}
          </Button>
          <p className="input-note">
            Optional translation uses the local AI on this Mac. It can make
            mistakes. Review names, numbers and words such as “not” before
            including it.
          </p>
          {draft && (
            <>
              <label>
                English translation — review and edit
                <textarea
                  value={draft}
                  rows={3}
                  maxLength={1000}
                  disabled={disabled}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    onChange({ ...value, englishTranslation: null });
                  }}
                />
              </label>
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  disabled={disabled || draft.trim().length < 5}
                  checked={value.englishTranslation !== null}
                  onChange={(e) =>
                    onChange({
                      ...value,
                      englishTranslation: e.target.checked
                        ? draft.trim()
                        : null,
                    })
                  }
                />
                I reviewed this English version. Include it alongside my
                original message.
              </label>
            </>
          )}
        </>
      )}
      {error && <p role="status">{error}</p>}
    </section>
  );
}
export function IncidentTranslation({
  incident,
}: {
  incident: {
    description: string;
    sourceLanguage: SosLanguage;
    englishTranslation: string | null;
  };
}) {
  return (
    <section
      className="incident-translation"
      aria-label="Original SOS and translation"
    >
      <p>
        <strong>Original SOS · {SosLanguages[incident.sourceLanguage]}</strong>
      </p>
      <p lang={incident.sourceLanguage}>{incident.description}</p>
      {incident.englishTranslation && (
        <>
          <p>
            <strong>
              English version · reviewed by sender, not independently verified
            </strong>
          </p>
          <p lang="en">{incident.englishTranslation}</p>
        </>
      )}
    </section>
  );
}
