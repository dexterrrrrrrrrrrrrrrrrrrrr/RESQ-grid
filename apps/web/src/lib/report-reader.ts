const LIMIT = 12000;
export async function readReport(
  file: File,
  signal: AbortSignal,
  progress: (message: string) => void,
): Promise<string> {
  if (file.size > 5 * 1024 * 1024 || file.size === 0)
    throw new Error('Choose a non-empty file up to 5 MB.');
  const check = () => {
    if (signal.aborted)
      throw new DOMException('Reading cancelled', 'AbortError');
  };
  let worker:
    | Awaited<ReturnType<(typeof import('tesseract.js'))['createWorker']>>
    | undefined;
  const ocr = async (image: File | HTMLCanvasElement) => {
    check();
    progress(
      'Reading image text locally. Check every result before continuing.',
    );
    if (!worker) {
      const { createWorker } = await import('tesseract.js');
      worker = await createWorker('eng', 1, {
        workerPath: '/report-reader/worker.min.js',
        corePath: '/report-reader/core',
        langPath: '/report-reader/lang',
        cacheMethod: 'none',
        workerBlobURL: false,
      });
      check();
    }
    return (await worker.recognize(image)).data.text;
  };
  const stop = () => {
    void worker?.terminate();
  };
  signal.addEventListener('abort', stop, { once: true });
  try {
    let text = '';
    const bytes = new Uint8Array(await file.arrayBuffer());
    check();
    const pdf = String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-';
    if (pdf) {
      progress('Reading PDF on this device…');
      const pdfjs = await import('pdfjs-dist');
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/build/pdf.worker.min.mjs',
        import.meta.url,
      ).href;
      const task = pdfjs.getDocument({ data: bytes, useSystemFonts: true });
      const abortPdf = () => {
        void task.destroy();
      };
      signal.addEventListener('abort', abortPdf, { once: true });
      try {
        const doc = await task.promise;
        check();
        if (doc.numPages > 5)
          throw new Error(
            'Choose a report of at most 5 pages. Split longer reports first.',
          );
        for (let i = 1; i <= doc.numPages; i++) {
          check();
          progress(`Reading page ${i} of ${doc.numPages}…`);
          const page = await doc.getPage(i);
          const content = await page.getTextContent();
          let pageText = content.items
            .map((item) =>
              'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '',
            )
            .join('');
          if (pageText.trim().length < 30) {
            const viewport = page.getViewport({ scale: 1.6 });
            if (viewport.width * viewport.height > 12000000)
              throw new Error(
                'PDF page is too large to read safely. Export a smaller page image.',
              );
            const canvas = document.createElement('canvas');
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            const context = canvas.getContext('2d');
            if (!context)
              throw new Error('Image reading is unavailable in this browser.');
            await page.render({ canvas, canvasContext: context, viewport })
              .promise;
            pageText = await ocr(canvas);
            canvas.width = 0;
            canvas.height = 0;
          }
          text += `\n${pageText}`;
          if (text.length > LIMIT)
            throw new Error(
              'Report exceeds 12,000 characters. Select a shorter report or paste a relevant section.',
            );
        }
      } finally {
        signal.removeEventListener('abort', abortPdf);
        await task.destroy();
      }
    } else if (
      file.type === 'text/plain' ||
      file.name.toLowerCase().endsWith('.txt')
    )
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    else if (
      (bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47) ||
      (bytes[0] === 0xff && bytes[1] === 0xd8)
    ) {
      const image = await createImageBitmap(file);
      try {
        if (image.width * image.height > 12000000)
          throw new Error('Photo is too large. Resize it below 12 megapixels.');
      } finally {
        image.close();
      }
      text = await ocr(file);
    } else
      throw new Error(
        'Use a PDF, PNG, JPEG or UTF-8 text report. HEIC photos must be exported as JPEG first.',
      );
    check();
    if (text.trim().length < 30)
      throw new Error(
        'Not enough readable text. Try a clearer image or paste the report text.',
      );
    if (text.length > LIMIT)
      throw new Error(
        'Report exceeds 12,000 characters. Select a shorter section.',
      );
    return text.trim();
  } finally {
    signal.removeEventListener('abort', stop);
    await worker?.terminate();
  }
}
