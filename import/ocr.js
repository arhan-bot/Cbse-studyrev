// OCR with Tesseract.js, loaded from the app's own vendor/tesseract folder (no internet, no account, no key).
// The files are NOT part of the app zip: the student downloads them once and uploads them to GitHub.
import { pdfRawToRgba } from './pdf.js';

export const OCR_FILES = ['tesseract.min.js', 'worker.min.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-lstm.wasm.js', 'eng.traineddata.gz'];
export const ocrBase = () => new URL('vendor/tesseract/', document.baseURI).href;

// { ok, missing:[names] }
export async function ocrFilesStatus() {
  const missing = [];
  for (const f of OCR_FILES) {
    try { const r = await fetch(ocrBase() + f, { method: 'HEAD', cache: 'no-store' }); if (!r.ok) missing.push(f); } catch { missing.push(f); }
  }
  return { ok: missing.length === 0, missing };
}

let scriptPromise = null;
function loadScript(src) {
  if (window.Tesseract) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.onload = resolve; s.onerror = () => { scriptPromise = null; reject(new Error('The OCR script could not be loaded.')); };
      document.head.appendChild(s);
    });
  }
  return scriptPromise;
}

// Returns { read(blob) -> { text, confidence }, stop() }.
export async function createOcr(onStatus) {
  const base = ocrBase().replace(/\/$/, '');
  await loadScript(base + '/tesseract.min.js');
  if (!window.Tesseract || !window.Tesseract.createWorker) throw new Error('The OCR script did not start.');
  const worker = await window.Tesseract.createWorker('eng', 1, {
    workerPath: base + '/worker.min.js', corePath: base, langPath: base, gzip: true, workerBlobURL: false,
    logger: (m) => { if (onStatus && m && m.status) onStatus(m); },
  });
  return {
    async read(blob) { const r = await worker.recognize(blob); return { text: (r.data && r.data.text) || '', confidence: (r.data && r.data.confidence) || 0 }; },
    async stop() { try { await worker.terminate(); } catch { /* ignore */ } },
  };
}

// Turns the image found in a scanned PDF page into a picture the OCR can read.
export async function ocrPageImageToBlob(img) {
  if (img.kind === 'jpeg') return new Blob([img.bytes], { type: 'image/jpeg' });
  const rgba = pdfRawToRgba(img);
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  c.getContext('2d').putImageData(new ImageData(rgba, img.width, img.height), 0, 0);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not prepare the page image.'))), 'image/png'));
}
