import { useEffect, useRef, useState } from 'react';
import { SosAssistResultSchema, type SosLanguage } from '@resq/shared';
import type { z } from 'zod';
import { Mic, Square } from 'lucide-react';
import { api, NetworkError } from '../lib/api';
import {
  recognitionConstructor,
  speechError,
  type Recognition,
} from '../lib/speech';
import { Button } from './ui/button';
type Availability = {
  available: boolean;
  model: string | null;
  message: string;
  requiresCloudConsent?: boolean;
};
type Draft = z.infer<typeof SosAssistResultSchema>;
export function VoiceSos({
  hasLocation,
  language = 'en-IN',
  onUse,
}: {
  hasLocation: boolean;
  language?: SosLanguage;
  onUse: (description: string) => void;
}) {
  const [transcript, setTranscript] = useState(''),
    [interim, setInterim] = useState('');
  const [cloudConsent, setCloudConsent] = useState(false);
  const [consent, setConsent] = useState(false),
    [readAloud, setReadAloud] = useState(false),
    [listening, setListening] = useState(false),
    [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(''),
    [draft, setDraft] = useState<Draft | null>(null);
  const [availability, setAvailability] = useState<Availability | null>(null);
  const recognition = useRef<Recognition | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    request = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void api<Availability>('/sos/assist/status', { signal: controller.signal })
      .then(setAvailability)
      .catch(() => {
        if (!controller.signal.aborted)
          setAvailability({
            available: false,
            model: null,
            message:
              'AI is unavailable. Dictation and typed SOS remain available.',
          });
      });
    return () => {
      controller.abort();
      request.current?.abort();
      const current = recognition.current;
      recognition.current = null;
      current?.abort();
      if (timer.current) clearTimeout(timer.current);
      window.speechSynthesis?.cancel();
    };
  }, []);
  function prompt(text: string) {
    if (!readAloud || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-IN';
    window.speechSynthesis.speak(utterance);
  }
  function stop() {
    recognition.current?.stop();
    if (timer.current) clearTimeout(timer.current);
  }
  function start() {
    setMessage('');
    setDraft(null);
    setInterim('');
    const Constructor = recognitionConstructor();
    if (!window.isSecureContext || !Constructor) {
      setMessage(
        'Voice input needs a compatible browser on HTTPS or localhost. You can type your description below.',
      );
      return;
    }
    if (!consent) {
      setMessage(
        'Please confirm the browser speech notice before starting the microphone.',
      );
      return;
    }
    window.speechSynthesis?.cancel();
    recognition.current?.abort();
    const current = new Constructor();
    recognition.current = current;
    current.lang = language;
    current.continuous = false;
    current.interimResults = true;
    current.onresult = (event) => {
      if (recognition.current !== current) return;
      let final = '',
        partial = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal)
          final += ' ' + event.results[i][0].transcript;
        else partial += ' ' + event.results[i][0].transcript;
      }
      if (final.trim())
        setTranscript((previous) =>
          (previous + ' ' + final).trim().slice(0, 2000),
        );
      setInterim(partial.trim());
      setDraft(null);
    };
    current.onerror = (event) => {
      if (recognition.current === current && event.error !== 'aborted')
        setMessage(speechError(event.error));
    };
    current.onend = () => {
      if (recognition.current === current) {
        setListening(false);
        setInterim('');
        recognition.current = null;
        if (timer.current) clearTimeout(timer.current);
      }
    };
    try {
      current.start();
      setListening(true);
      timer.current = setTimeout(() => current.stop(), 45000);
    } catch {
      recognition.current = null;
      setListening(false);
      setMessage('Could not start the microphone. Type below or try again.');
    }
  }
  async function assist() {
    setBusy(true);
    setMessage('');
    setDraft(null);
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 60000);
    try {
      const result = SosAssistResultSchema.parse(
        await api('/sos/assist', {
          method: 'POST',
          body: JSON.stringify({ transcript, hasLocation, cloudConsent }),
          signal: controller.signal,
        }),
      );
      if (controller.signal.aborted) return;
      setDraft(result);
      prompt(result.question);
    } catch (e) {
      if (!controller.signal.aborted)
        setMessage(
          e instanceof NetworkError
            ? 'Could not connect to the AI assistant. Your text is still here. Retry the draft, or use your text directly. Preparing a draft does not send an SOS.'
            : e instanceof Error
              ? e.message
              : 'Could not prepare draft.',
        );
      else
        setMessage(
          'The assistant took too long. You can still use the spoken text or type your SOS.',
        );
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }
  return (
    <section className="voice-sos" aria-label="Voice-assisted SOS">
      <h3>Talk through your SOS</h3>
      <p>
        Tell us what happened and where help is needed. You review the details
        and choose when to send.
      </p>
      <p className="input-note">
        Your browser’s speech provider may process microphone audio. The app
        does not store recordings. AI drafting sends the text below to the
        configured model only when you select Prepare with AI.
      </p>
      <label className="checkbox-field">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          disabled={listening}
        />
        I agree to use browser speech recognition for this recording.
      </label>
      <div className="care-controls">
        <Button
          type="button"
          variant="outline"
          disabled={!consent || busy}
          onClick={listening ? stop : start}
        >
          {listening ? (
            <>
              <Square size={16} />
              Stop microphone
            </>
          ) : (
            <>
              <Mic size={16} />
              Start microphone
            </>
          )}
        </Button>
        <label className="checkbox-field">
          <input
            type="checkbox"
            checked={readAloud}
            onChange={(e) => setReadAloud(e.target.checked)}
          />
          Read follow-up prompts aloud
        </label>
      </div>
      {listening && (
        <p role="status">
          Listening… Speak one short update, then stop. You can add another
          recording.
        </p>
      )}
      {interim && (
        <p className="input-note" aria-live="polite">
          Hearing: {interim}
        </p>
      )}
      <label>
        Spoken details (editable)
        <textarea
          value={transcript}
          onChange={(e) => {
            setTranscript(e.target.value);
            setDraft(null);
          }}
          maxLength={2000}
          rows={3}
          disabled={busy || listening}
          placeholder="What happened? What landmark should the crew look for?"
        />
      </label>
      <p className="input-note">
        {availability?.message ?? 'Checking AI…'}
        {availability?.available && availability.model
          ? ` Model: ${availability.model}.`
          : ''}
      </p>
      {!availability?.available && (
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => {
            void api<{
              available: boolean;
              model: string | null;
              message: string;
            }>('/sos/assist/status')
              .then(setAvailability)
              .catch(() =>
                setMessage(
                  'AI is still unavailable. Use spoken text directly or type your SOS.',
                ),
              );
          }}
        >
          Check AI again
        </Button>
      )}
      {availability?.requiresCloudConsent && (
        <label className="checkbox-field">
          <input
            type="checkbox"
            checked={cloudConsent}
            onChange={(e) => setCloudConsent(e.target.checked)}
            disabled={busy}
          />
          I agree to send this SOS text to NVIDIA for cloud AI processing. Audio
          and device GPS fields are not attached. Any location details included
          in this text will be sent.
        </label>
      )}
      <div className="care-controls">
        <Button
          type="button"
          disabled={
            busy ||
            listening ||
            transcript.trim().length < 5 ||
            !availability?.available ||
            (availability.requiresCloudConsent && !cloudConsent)
          }
          onClick={() => void assist()}
        >
          {busy ? 'Preparing your draft…' : 'Prepare with AI'}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy || listening || transcript.trim().length < 5}
          onClick={() => {
            onUse(transcript.trim().slice(0, 500));
            setMessage(
              transcript.trim().length > 500
                ? 'First 500 characters copied. Review and shorten as needed. Nothing has been sent.'
                : 'Spoken text copied into your request below. Review it before sending.',
            );
          }}
        >
          Use spoken text directly
        </Button>
      </div>
      {message && <p role="status">{message}</p>}
      {draft && (
        <div className="voice-draft">
          <h4>Review your draft</h4>
          <p>{draft.description}</p>
          {draft.locationHint && (
            <p>
              Reported landmark: {draft.locationHint}. Select the actual point
              on the map below; this text has not set a location.
            </p>
          )}
          <p>{draft.question}</p>
          <Button
            type="button"
            onClick={() => {
              onUse(draft.description);
              setMessage(
                'Draft copied into your request below. Check the location and select Send help request when ready.',
              );
            }}
          >
            Use this draft in my SOS
          </Button>
          <p className="input-note">
            Nothing has been sent. This assistant does not diagnose, set
            urgency, assign a crew or confirm that help is coming.
          </p>
        </div>
      )}
    </section>
  );
}
