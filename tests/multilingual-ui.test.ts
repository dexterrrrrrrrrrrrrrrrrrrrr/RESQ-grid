// @vitest-environment jsdom
import { VoiceSos } from '../apps/web/src/components/VoiceSos';
import { act, createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { it, expect, vi } from 'vitest';
import {
  SosDetails,
  type SosText,
} from '../apps/web/src/components/SosDetails';
const mocks = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../apps/web/src/lib/api', () => ({ api: mocks.api }));
it('requires translation review, invalidates it when edited and ignores late results after source changes', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  let current: SosText = {
    description: 'ನನಗೆ ಸಹಾಯ ಬೇಕು',
    sourceLanguage: 'kn-IN',
    englishTranslation: null,
  };
  let external!: (value: SosText) => void;
  function Wrapper() {
    const [value, setValue] = useState(current);
    external = setValue;
    current = value;
    return h(SosDetails, { value, onChange: setValue });
  }
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  mocks.api.mockResolvedValueOnce({ english: 'I need help.' });
  const translate = () => host.querySelector('button')!.click();
  try {
    await act(async () => root.render(h(Wrapper)));
    await act(async () => translate());
    expect(host.textContent).toContain('English translation');
    expect(current.englishTranslation).toBeNull();
    await act(async () =>
      host.querySelector<HTMLInputElement>('input[type=checkbox]')!.click(),
    );
    expect(current.englishTranslation).toBe('I need help.');
    await act(async () =>
      external({
        ...current,
        description: 'ನಾನು ಬಸ್ ನಿಲ್ದಾಣದ ಬಳಿ ಇದ್ದೇನೆ.',
        englishTranslation: null,
      }),
    );
    expect(host.textContent).not.toContain('English translation — review');
    let resolve!: (value: unknown) => void;
    mocks.api.mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    await act(async () => translate());
    await act(async () =>
      external({
        ...current,
        sourceLanguage: 'hi-IN',
        description: 'मुझे मदद चाहिए',
        englishTranslation: null,
      }),
    );
    await act(async () => resolve({ english: 'Stale previous translation.' }));
    expect(host.textContent).not.toContain('Stale previous translation');
    expect(current.englishTranslation).toBeNull();
    expect(host.querySelector<HTMLSelectElement>('select')!.value).toBe(
      'hi-IN',
    );
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});

it.each(['hi-IN', 'kn-IN'] as const)(
  'sets browser dictation to %s and stops it on exit',
  async (language) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('isSecureContext', true);
    const instances: FakeRecognition[] = [];
    class FakeRecognition {
      lang = '';
      continuous = false;
      interimResults = false;
      onresult = null;
      onerror = null;
      onend = null;
      start = vi.fn();
      stop = vi.fn();
      abort = vi.fn();
      constructor() {
        instances.push(this);
      }
    }
    vi.stubGlobal('SpeechRecognition', FakeRecognition);
    mocks.api.mockResolvedValue({
      available: false,
      model: null,
      message: 'No model needed for dictation',
    });
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(
          h(VoiceSos, { language, hasLocation: false, onUse: vi.fn() }),
        ),
      );
      await act(async () =>
        host.querySelector<HTMLInputElement>('input[type=checkbox]')!.click(),
      );
      await act(async () =>
        Array.from(host.querySelectorAll('button'))
          .find((b) => b.textContent?.includes('Start microphone'))!
          .click(),
      );
      expect(instances[0].lang).toBe(language);
      expect(instances[0].start).toHaveBeenCalledOnce();
      await act(async () => root.unmount());
      expect(instances[0].abort).toHaveBeenCalledOnce();
    } finally {
      if (host.hasChildNodes()) await act(async () => root.unmount());
      host.remove();
      vi.unstubAllGlobals();
    }
  },
);
