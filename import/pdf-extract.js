// Turns chosen page ranges of a PDF (or one photo) into text sections.
// Text pages are read directly. Scanned pages go through OCR, if the OCR files are installed.
import { splitSections, normaliseText } from './text.js';
import { ocrPageImageToBlob } from './ocr.js';

export const OCR_LOW_CONFIDENCE = 70;

const spanText = (list) => {
  const runs = [];
  for (const n of list) { if (runs.length && n === runs[runs.length - 1][1] + 1) runs[runs.length - 1][1] = n; else runs.push([n, n]); }
  return runs.map(([a, b]) => (a === b ? `${a + 1}` : `${a + 1}-${b + 1}`)).join(', ');
};

// ranges: [{ title, from, to }]  (0-based pages). info: result of doc.scanPages().
// ocr: { read(blob) } or null. Returns { type:'pdf', sections, table:null, warnings }.
export async function buildPdfExtraction(doc, info, ranges, { ocr = null, signal = null, onProgress = null } = {}) {
  const warnings = [];
  const sections = [];
  const skippedScans = [], lowConf = [], ocrPages = [], garbled = [], failed = [];
  const total = ranges.reduce((n, r) => n + (r.to - r.from + 1), 0);
  let done = 0;
  const tick = (label) => { done++; if (onProgress) onProgress(done, total, label); };
  const checkStop = () => { if (signal && signal.aborted) throw new Error('Cancelled'); };

  for (const r of ranges) {
    const parts = []; // { kind:'text', from, to } | { kind:'ocr', text }
    let run = null;
    for (let i = r.from; i <= r.to; i++) {
      checkStop();
      const pi = info[i];
      if (pi && pi.scanned) {
        run = null;
        if (!ocr) { skippedScans.push(i); tick(`Page ${i + 1}`); continue; }
        try {
          const img = await doc.pageImage(i);
          if (!img || img.kind === 'unsupported') { failed.push([i, img ? img.filter : 'no picture']); tick(`Page ${i + 1}`); continue; }
          const res = await ocr.read(await ocrPageImageToBlob(img));
          ocrPages.push(i);
          if (res.confidence < OCR_LOW_CONFIDENCE) lowConf.push(i);
          if (normaliseText(res.text)) parts.push({ kind: 'ocr', text: normaliseText(res.text) });
        } catch (e) { if (e.message === 'Cancelled') throw e; failed.push([i, e.message]); }
        tick(`Page ${i + 1} (OCR)`);
      } else {
        if (pi && pi.garbled) garbled.push(i);
        if (run) run.to = i; else { run = { kind: 'text', from: i, to: i }; parts.push(run); }
        tick(`Page ${i + 1}`);
      }
    }
    const secs = [];
    for (const p of parts) {
      if (p.kind === 'text') secs.push(...await doc.textSections(p.from, p.to, r.title));
      else secs.push(...splitSections(p.text, r.title));
    }
    const kept = secs.filter((s) => s.text && s.text.trim());
    kept.forEach((s) => {
      const t = kept.length > 1 && s.title !== r.title ? `${r.title}: ${s.title}` : s.title;
      sections.push({ title: t.slice(0, 160), text: s.text });
    });
  }
  if (ocrPages.length) warnings.push(`Pages ${spanText(ocrPages)} were read with OCR (the computer reads the picture of the page). OCR makes mistakes, so check this text carefully before using it.`);
  if (lowConf.length) warnings.push(`OCR was not sure about pages ${spanText(lowConf)}. Check these first.`);
  if (skippedScans.length) warnings.push(`Pages ${spanText(skippedScans)} are scans and were left out, because the OCR files are not installed yet.`);
  if (garbled.length) warnings.push(`The text on pages ${spanText(garbled)} may be garbled (unusual font). Check it, or copy it from the original.`);
  if (failed.length) warnings.push(`These pages could not be read: ${failed.map(([i, why]) => `${i + 1} (${why})`).join('; ')}.`);
  return { type: 'pdf', sections, table: null, warnings };
}

// One photo (JPG or PNG) through OCR.
export async function buildImageExtraction(file, ocr, title) {
  const res = await ocr.read(file);
  const text = normaliseText(res.text);
  const warnings = ['This text was read from a picture with OCR. OCR makes mistakes, so check it carefully before using it.'];
  if (res.confidence < OCR_LOW_CONFIDENCE) warnings.push('OCR was not sure about this picture. A straight, bright, sharp photo gives better results.');
  return { type: 'image', sections: text ? splitSections(text, title) : [], table: null, warnings };
}
