import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { mkdir, copyFile, readdir } from 'node:fs/promises';
const require = createRequire(import.meta.url);
const target = 'apps/web/public/report-reader';
await mkdir(`${target}/core`, { recursive: true });
await mkdir(`${target}/lang`, { recursive: true });
const worker = dirname(require.resolve('tesseract.js/package.json'));
await copyFile(join(worker, 'dist/worker.min.js'), `${target}/worker.min.js`);
const core = dirname(require.resolve('tesseract.js-core/package.json'));
for (const file of await readdir(core))
  if (file.endsWith('.wasm') || file.endsWith('.wasm.js'))
    await copyFile(join(core, file), `${target}/core/${file}`);
const lang = dirname(require.resolve('@tesseract.js-data/eng/package.json'));
await copyFile(
  join(lang, '4.0.0_best_int/eng.traineddata.gz'),
  `${target}/lang/eng.traineddata.gz`,
);
console.log(
  'Prepared local-only report OCR worker, engine and English language assets.',
);
