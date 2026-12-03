// Import screens for PDFs and photos: choose chapters or pages, read them (OCR for scans), then go to the check-and-correct screen.
import { openPdf } from '../import/pdf.js';
import { buildPdfExtraction, buildImageExtraction } from '../import/pdf-extract.js';
import { ocrFilesStatus, createOcr, OCR_FILES } from '../import/ocr.js';
import { saveImport } from '../data/imports.js';
import { esc, href } from '../shell/util.js';

const AUTO_SELECT_MAX_PAGES = 60;

const missingHelp = (missing) => `<div class="notice"><strong>The OCR files are not installed yet.</strong> OCR reads scanned pages and photos. To turn it on, put these files in a folder named <code>vendor/tesseract</code> in your GitHub repository: ${OCR_FILES.map((f) => `<code>${esc(f)}</code>`).join(', ')}.${missing.length < OCR_FILES.length ? ` Still missing: ${missing.map((f) => `<code>${esc(f)}</code>`).join(', ')}.` : ''}</div>`;

export async function startOcrImport(el, file, crumbs, onBack) {
  el.onclick = (e) => { if (e.target.closest && e.target.closest('[data-back]')) onBack(); };
  const ext = (file.name.toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1];
  if (ext === 'pdf') return renderPdf(el, file, crumbs);
  return renderPhoto(el, file, crumbs);
}

function shell(crumbs, title, inner) {
  return `${crumbs}<header class="page-head"><h1>${esc(title)}</h1><p>Your file is read on this device. Nothing is uploaded.</p></header>${inner}`;
}
const backLink = '<p><button type="button" class="btn-quiet" data-back>Choose another file</button></p>';

// ------------------------------------------------------------------ photos
async function renderPhoto(el, file, crumbs) {
  el.innerHTML = shell(crumbs, 'Import a photo', '<p class="sub" id="status" role="status">Checking the OCR files…</p><p class="form-error" id="err" role="alert"></p>');
  const status = el.querySelector('#status'), err = el.querySelector('#err');
  const st = await ocrFilesStatus();
  if (!st.ok) { status.textContent = ''; el.insertAdjacentHTML('beforeend', missingHelp(st.missing) + backLink); return; }
  let ocr = null;
  try {
    status.textContent = 'Starting OCR (the first time can take a minute)…';
    ocr = await createOcr((m) => { status.textContent = m.progress != null && m.status ? `${m.status} ${Math.round(m.progress * 100)}%` : (m.status || ''); });
    const extraction = await buildImageExtraction(file, ocr, file.name.replace(/\.\w+$/, ''));
    if (!extraction.sections.length) throw new Error('No text was found in this picture. Try a straighter, brighter, sharper photo.');
    const { extract } = await saveImport(file, extraction);
    location.hash = href('data', 'extract', extract.id);
  } catch (e) { status.textContent = ''; err.textContent = e.message; el.insertAdjacentHTML('beforeend', backLink); }
  finally { if (ocr) await ocr.stop(); }
}

// ------------------------------------------------------------------ PDFs
async function renderPdf(el, file, crumbs) {
  el.innerHTML = shell(crumbs, file.name, '<div class="meter" id="m"><span style="width:0"></span></div><p class="sub" id="status" role="status">Opening the PDF…</p><p class="form-error" id="err" role="alert"></p>');
  const bar = el.querySelector('#m span'), status = el.querySelector('#status'), err = el.querySelector('#err');
  const prog = (label) => (d, t) => { bar.style.width = `${Math.round((d / t) * 100)}%`; status.textContent = `${label} ${d} of ${t}`; };
  let doc, info, found;
  try {
    doc = await openPdf(await file.arrayBuffer());
    info = await doc.scanPages(prog('Checking page'));
    found = await doc.suggestChapters(prog('Looking for chapters, page'));
  } catch (e) { status.textContent = ''; el.querySelector('#m').remove(); err.textContent = e.message; el.insertAdjacentHTML('beforeend', backLink); return; }

  const n = doc.pageCount;
  const scannedPages = info.filter((i) => i.scanned).map((i) => i.index);
  let rows = found.chapters.map((c) => ({ title: c.title, from: c.from + 1, to: c.to + 1, on: n <= AUTO_SELECT_MAX_PAGES }));
  if (!rows.length) rows = [{ title: file.name.replace(/\.\w+$/, ''), from: 1, to: Math.min(n, AUTO_SELECT_MAX_PAGES), on: true }];
  const st = scannedPages.length ? await ocrFilesStatus() : { ok: true, missing: [] };

  const how = found.source === 'bookmarks' ? 'These chapters come from the PDF’s own bookmarks.'
    : found.source === 'headings' ? 'These chapters were guessed from headings in the text. They may be wrong, so check the names and page numbers.'
    : 'No chapters were found. Choose the pages you want.';

  function rowHtml(r, i) {
    return `<div class="card" data-i="${i}" style="display:grid;gap:.5rem">
      <label><input type="checkbox" class="r-on" ${r.on ? 'checked' : ''}> Use this part</label>
      <div class="field"><label>Name<input class="r-title" value="${esc(r.title)}" maxlength="160"></label></div>
      <div class="form-grid"><div class="field"><label>From page<input type="number" class="r-from" min="1" max="${n}" value="${r.from}"></label></div>
      <div class="field"><label>To page<input type="number" class="r-to" min="1" max="${n}" value="${r.to}"></label></div></div>
      <p><button type="button" class="btn-small r-del">Remove</button></p></div>`;
  }
  function draw() {
    el.innerHTML = shell(crumbs, file.name, `
      <div class="card"><p>${n} page${n === 1 ? '' : 's'}${scannedPages.length ? `, ${scannedPages.length} of them look like scans (pictures of pages with no text)` : ''}.</p>
        <p class="sub">${esc(how)} Tick the parts to import. You can change the names and page numbers. Large books are easier in smaller parts.</p></div>
      ${scannedPages.length && !st.ok ? missingHelp(st.missing) : ''}
      ${scannedPages.length && st.ok ? '<p class="notice">Scanned pages are read with OCR. It is slow (about 10 to 30 seconds a page on an iPad) and can make mistakes. Choose only the pages you need.</p>' : ''}
      <div id="rows">${rows.map(rowHtml).join('')}</div>
      <p><button type="button" class="btn-quiet" id="add">Add a page range</button></p>
      <p class="sub" id="summary"></p>
      <p class="form-error" id="err" role="alert"></p>
      <div class="rate"><button type="button" class="btn" id="go">Read the selected pages</button><button type="button" class="btn-quiet" id="stop" hidden>Stop</button></div>
      <div class="meter" id="m" hidden><span style="width:0"></span></div><p class="sub" id="status" role="status"></p>
      ${backLink}`);
    wire();
  }
  function collect() {
    return [...el.querySelectorAll('#rows [data-i]')].map((d) => ({
      on: d.querySelector('.r-on').checked, title: d.querySelector('.r-title').value.trim(),
      from: parseInt(d.querySelector('.r-from').value, 10), to: parseInt(d.querySelector('.r-to').value, 10),
    }));
  }
  const problem = (r) => {
    if (!r.title) return 'Give each selected part a name.';
    if (!(r.from >= 1 && r.to <= n && r.from <= r.to)) return `Page numbers must be between 1 and ${n}, and “from” cannot be after “to”.`;
    return '';
  };
  function wire() {
    const go = el.querySelector('#go'), summary = el.querySelector('#summary'), errEl = el.querySelector('#err');
    function refresh() {
      rows = collect();
      const sel = rows.filter((r) => r.on);
      const bad = sel.map(problem).find(Boolean);
      const pages = new Set();
      sel.forEach((r) => { for (let p = r.from; p <= r.to && p <= n; p++) pages.add(p - 1); });
      const sc = [...pages].filter((p) => info[p] && info[p].scanned).length;
      summary.textContent = sel.length ? `${pages.size} page${pages.size === 1 ? '' : 's'} selected${sc ? `, ${sc} need OCR` : ''}.` : 'Nothing is selected.';
      errEl.textContent = bad || '';
      go.disabled = !sel.length || !!bad;
    }
    el.addEventListener('input', refresh); el.addEventListener('change', refresh);
    el.querySelector('#add').onclick = () => { rows = collect(); rows.push({ title: 'Pages', from: 1, to: Math.min(n, 10), on: true }); draw(); };
    el.querySelectorAll('.r-del').forEach((b) => { b.onclick = () => { const i = +b.closest('[data-i]').dataset.i; rows = collect(); rows.splice(i, 1); draw(); }; });
    go.onclick = () => read(collect().filter((r) => r.on));
    refresh();
  }

  async function read(sel) {
    const go = el.querySelector('#go'), stop = el.querySelector('#stop'), m = el.querySelector('#m'), s2 = el.querySelector('#status'), errEl = el.querySelector('#err');
    const ctl = new AbortController();
    go.disabled = true; stop.hidden = false; m.hidden = false; errEl.textContent = '';
    stop.onclick = () => { ctl.abort(); s2.textContent = 'Stopping…'; };
    let ocr = null;
    try {
      const needOcr = sel.some((r) => { for (let p = r.from - 1; p <= r.to - 1; p++) if (info[p] && info[p].scanned) return true; return false; });
      if (needOcr) {
        const status = await ocrFilesStatus();
        if (status.ok) { s2.textContent = 'Starting OCR (the first time can take a minute)…'; ocr = await createOcr(); }
      }
      const ranges = sel.map((r) => ({ title: r.title, from: r.from - 1, to: r.to - 1 }));
      const extraction = await buildPdfExtraction(doc, info, ranges, {
        ocr, signal: ctl.signal,
        onProgress: (d, t, label) => { m.querySelector('span').style.width = `${Math.round((d / t) * 100)}%`; s2.textContent = `${label} (${d} of ${t})`; },
      });
      if (!extraction.sections.length) throw new Error(extraction.warnings.length ? `No text could be read. ${extraction.warnings.join(' ')}` : 'No readable text was found in these pages.');
      const { extract } = await saveImport(file, extraction);
      location.hash = href('data', 'extract', extract.id);
    } catch (e) {
      s2.textContent = '';
      errEl.textContent = e.message === 'Cancelled' ? 'Stopped. Nothing was saved.' : e.message;
      go.disabled = false; stop.hidden = true; m.hidden = true;
    } finally { if (ocr) await ocr.stop(); }
  }
  draw();
}
