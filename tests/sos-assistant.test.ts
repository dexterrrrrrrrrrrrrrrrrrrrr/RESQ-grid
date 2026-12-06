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

describe('Hosted NVIDIA SOS assistant', () => {
  function hosted() {
    vi.stubEnv('SOS_AI_PROVIDER', 'nvidia');
    vi.stubEnv('NVIDIA_API_KEY', 'fixture-private-key');
    vi.stubEnv(
      'NVIDIA_SOS_MODEL',
      'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
    );
  }
  it('requires explicit cloud consent before sending any text', async () => {
    hosted();
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const response = await request(app())
      .post('/sos/assist')
      .send({ transcript, hasLocation: false });
    expect(response.status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('authenticates server-side, validates grounded output and labels NVIDIA honestly', async () => {
    hosted();
    const fetcher = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify(evidence) } }],
          }),
        ),
    );
    vi.stubGlobal('fetch', fetcher);
    const response = await request(app()).post('/sos/assist').send({
      transcript,
      hasLocation: false,
      cloudConsent: true,
      latitude: 12.9,
    });
    expect(response.status).toBe(200);
    expect(response.body.source).toBe('NVIDIA_MODEL');
    expect(response.body.model).toBe(
      'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
    );
    const [url, options] = fetcher.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe('https://integrate.api.nvidia.com/v1/chat/completions');
    expect(options.headers).toMatchObject({
      Authorization: 'Bearer fixture-private-key',
    });
    const payload = JSON.parse(options.body as string);
    expect(payload.messages[1].content).toBe(transcript);
    expect(payload.model).toBe('nvidia/nemotron-3-nano-omni-30b-a3b-reasoning');
    expect(payload).not.toHaveProperty('latitude');
    expect(payload).not.toHaveProperty('keep_alive');
    expect(payload).not.toHaveProperty('response_format');
    expect(payload.reasoning_budget).toBe(128);
    expect(response.text).not.toContain('fixture-private-key');
  });
  it('reports availability only when the configured model is returned by NVIDIA', async () => {
    hosted();
    const fetcher = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            data: [{ id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning' }],
          }),
        ),
    );
    vi.stubGlobal('fetch', fetcher);
    const response = await request(app()).get('/sos/assist/status');
    expect(response.body).toMatchObject({
      available: true,
      provider: 'nvidia',
      requiresCloudConsent: true,
    });
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(response.text).not.toContain('fixture-private-key');
  });
  it('fails closed without a key or with a missing model', async () => {
    hosted();
    vi.stubEnv('NVIDIA_API_KEY', '');
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    expect(
      (await request(app()).get('/sos/assist/status')).body.available,
    ).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
    vi.stubEnv('NVIDIA_API_KEY', 'fixture-private-key');
    fetcher.mockResolvedValue(new Response(JSON.stringify({ data: [] })));
    expect(
      (await request(app()).get('/sos/assist/status')).body.available,
    ).toBe(false);
  });
  it.each([401, 429, 503])(
    'keeps manual SOS available and hides provider errors (%s)',
    async (status) => {
      hosted();
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response('private provider details', { status })),
      );
      const response = await request(app())
        .post('/sos/assist')
        .send({ transcript, hasLocation: true, cloudConsent: true });
      expect(response.status).toBe(503);
      expect(response.text).not.toContain('private provider details');
      expect(response.body.message).toContain('manually');
    },
  );
  it('rejects invented medical details from the hosted model', async () => {
    hosted();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      ...evidence,
                      facts: ['Patient is unconscious'],
                    }),
                  },
                },
              ],
            }),
          ),
      ),
    );
    const response = await request(app())
      .post('/sos/assist')
      .send({ transcript, hasLocation: false, cloudConsent: true });
    expect(response.status).toBe(503);
  });
});
