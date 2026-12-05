import 'dotenv/config';
import { spawn } from 'node:child_process';
const child = spawn(
  'ollama',
  [
    'pull',
    process.argv[2] === 'translation'
      ? (process.env.SOS_TRANSLATION_MODEL ?? 'translategemma:4b')
      : (process.env.SOS_MODEL ?? 'nemotron-3-nano:4b'),
  ],
  { stdio: 'inherit' },
);
child.on('error', () => {
  console.error('Install Ollama from https://ollama.com first.');
  process.exitCode = 1;
});
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
