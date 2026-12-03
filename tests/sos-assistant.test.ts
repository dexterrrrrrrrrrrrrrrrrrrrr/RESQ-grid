import { afterEach, describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import {
  createSosAssistantRouter,
  verifiedSosDraft,
  validateTranslation,
} from '../apps/api/src/sos-assistant.js';
import { WorkflowError } from '../apps/api/src/emergencies.js';
import { speechError } from '../apps/web/src/lib/speech.js';
const transcript = 'My friend fell from a bike. We are near Central station.';
const evidence = {
  facts: ['My friend fell from a bike'],
  landmarkQuote: 'Central station',
};
function app(role = 'CITIZEN') {
  const a = express();
  a.use(express.json());
  a.use((_req, res, next) => {
    res.locals.user = { id: 'test-user', role };
    next();
  });
  a.use(createSosAssistantRouter());
  a.use(
    (
      error: Error,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      void _next;
      res
        .status(error instanceof WorkflowError ? error.status : 500)
        .json({ message: error.message });
    },
  );
  return a;
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe('Evidence-bound local SOS assistant', () => {
  it('uses only reported words and keeps location selection separate', () => {
    const draft = verifiedSosDraft(
      evidence,
      transcript,
      false,
      'fixture-model',
    );
    expect(draft.description).toBe('My friend fell from a bike');
    expect(draft.locationHint).toBe('Central station');
    expect(draft.question).toContain('Select and confirm');
    expect(draft).not.toHaveProperty('priority');
    expect(draft).not.toHaveProperty('latitude');
  });
  it('rejects invented symptoms and locations', () => {
    expect(() =>
      verifiedSosDraft(
        { ...evidence, facts: ['Patient is unconscious'] },
        transcript,
        false,
        'fixture',
      ),
    ).toThrow();
    expect(() =>
      verifiedSosDraft(
        { ...evidence, landmarkQuote: 'West hospital' },
        transcript,
        false,
        'fixture',
      ),
    ).toThrow();
  });
  it('asks for actual location without providing clinical instructions', () => {
    const d = verifiedSosDraft(
      { ...evidence, landmarkQuote: null },
      transcript,
      false,
      'fixture',
    );
    expect(d.question).toContain('Where should the crew find you');
    expect(
      verifiedSosDraft(evidence, transcript, true, 'fixture').question,
    ).toContain('Review');
  });
  it('denies other roles and validates input before contacting a model', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    expect(
      (
        await request(app('COMMAND'))
          .post('/sos/assist')
          .send({ transcript, hasLocation: false })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app())
          .post('/sos/assist')
          .send({ transcript: 'hi', hasLocation: false })
      ).status,
    ).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('handles a structured model response without creating an incident', async () => {
    const fetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ message: { content: JSON.stringify(evidence) } }),
          { status: 200 },
        ),
    );
    vi.stubGlobal('fetch', fetch);
    const a = app();
    const response = await request(a)
      .post('/sos/assist')
      .send({ transcript, hasLocation: false });
    expect(response.status).toBe(200);
    expect(response.body.source).toBe('LOCAL_MODEL');
    const body = JSON.parse(fetch.mock.calls[0][1].body);
    expect(body.stream).toBe(false);
    expect(body.messages[0].content).toContain('Never infer');
    expect(
      (
        await request(a)
          .post('/sos/assist')
          .send({ transcript, hasLocation: false })
      ).status,
    ).toBe(429);
  });
  it('fails safely for unavailable models and refuses external model destinations', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('private details');
      }),
    );
    const response = await request(app())
      .post('/sos/assist')
      .send({ transcript, hasLocation: false });
    expect(response.status).toBe(503);
    expect(response.body.message).not.toContain('private details');
    vi.stubEnv('SOS_OLLAMA_URL', 'https://external.example');
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    expect(
      (await request(app()).get('/sos/assist/status')).body.available,
    ).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('rejects malformed or ungrounded model output instead of silently replacing the SOS', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              message: {
                content: JSON.stringify({
                  ...evidence,
                  facts: ['An ambulance is coming now'],
                }),
              },
            }),
            { status: 200 },
          ),
      ),
    );
    expect(
      (
        await request(app())
          .post('/sos/assist')
          .send({ transcript, hasLocation: false })
      ).status,
    ).toBe(503);
  });
  it('keeps speech failures actionable without claiming delivery', () => {
    expect(speechError('network')).toContain('has not been sent');
    expect(speechError('not-allowed')).toContain('permission');
    expect(speechError('audio-capture')).toContain('No microphone');
  });
});

describe('Multilingual translation boundaries', () => {
  it('keeps numerals and rejects changes or a non-English result', () => {
    expect(
      validateTranslation(
        { english: '2 people need help near the bus stop.' },
        '2 लोगों को मदद चाहिए।',
      ).english,
    ).toContain('2 people');
    expect(
      validateTranslation(
        { english: 'Two people need help.' },
        '2 लोगों को मदद चाहिए।',
      ).english,
    ).toContain('Two');
    expect(() =>
      validateTranslation(
        { english: 'Three people need help.' },
        '2 लोगों को मदद चाहिए।',
      ),
    ).toThrow();
    expect(() =>
      validateTranslation(
        { english: '3 people need help.' },
        '2 लोगों को मदद चाहिए।',
      ),
    ).toThrow();
    expect(() =>
      validateTranslation({ english: 'ನನಗೆ ಸಹಾಯ ಬೇಕು' }, 'ನನಗೆ ಸಹಾಯ ಬೇಕು'),
    ).toThrow();
  });
  it('uses the local model and returns a translation without creating a request', async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            message: {
              content: 'I need help near the bus stop.',
            },
          }),
          { status: 200 },
        ),
    );
    vi.stubGlobal('fetch', fetcher);
    const response = await request(app())
      .post('/sos/translate')
      .send({ text: 'ನನಗೆ ಬಸ್ ನಿಲ್ದಾಣದ ಬಳಿ ಸಹಾಯ ಬೇಕು.', language: 'kn-IN' });
    expect(response.status).toBe(200);
    expect(response.body.english).toContain('bus stop');
    const body = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(body.messages[0].content).toContain('Kannada');
    expect(String(fetcher.mock.calls[0][0])).toContain('127.0.0.1');
  });
  it('rejects staff, unsupported languages and unavailable models without a fabricated translation', async () => {
    expect(
      (
        await request(app('COMMAND'))
          .post('/sos/translate')
          .send({ text: 'नमस्ते मुझे मदद चाहिए', language: 'hi-IN' })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app())
          .post('/sos/translate')
          .send({ text: 'Need help', language: 'te-IN' })
      ).status,
    ).toBe(400);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline');
      }),
    );
    const response = await request(app())
      .post('/sos/translate')
      .send({ text: 'नमस्ते मुझे मदद चाहिए', language: 'hi-IN' });
    expect(response.status).toBe(503);
    expect(response.body).not.toHaveProperty('english');
  });
});
