export interface RecognitionResultEvent {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}
export interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
export function recognitionConstructor(): (new () => Recognition) | undefined {
  const host = window as typeof window & {
    SpeechRecognition?: new () => Recognition;
    webkitSpeechRecognition?: new () => Recognition;
  };
  return host.SpeechRecognition ?? host.webkitSpeechRecognition;
}
export function speechError(code: string) {
  if (['not-allowed', 'service-not-allowed'].includes(code))
    return 'Microphone or speech permission was denied. Allow it in your browser, or type your request.';
  if (code === 'no-speech')
    return 'No speech was detected. Try again or type below.';
  if (code === 'network')
    return 'Browser speech recognition could not connect. Type below; your request has not been sent.';
  if (code === 'audio-capture')
    return 'No microphone is available. Connect one or type below.';
  return 'Speech recognition stopped. You can retry or edit the text below.';
}
