import { extractFile, ACCEPT, needsOcrFlow } from '../import/extract.js';
import { startOcrImport } from './pdf-import.js';
import {
  saveImport, listImports, getImport, getExtract, saveExtract, deleteOriginal, deleteImport,
  getDrafts, saveDrafts, loadCurriculumTree, suggestForSections,
} from '../data/imports.js';
import { createCard, mergeIntoExisting, listCards, FORMATS } from '../data/flashcards.js';
import { generateCards, sanitizeCard, MODES } from '../ai/generate.js';
import { findDuplicates } from '../ai/similarity.js';
import { listProviders } from '../ai/providers.js';
import { getSetting, setSetting } from '../data/settings.js';
import { buildExportRows, csvBlob, xlsxBlob, downloadBlob } from '../data/export.js';
import { renderRich } from '../shell/math.js';
import { esc, href } from '../shell/util.js';

export async function renderData(el, section, params = []) {
  const [page, id] = params;
  if (page === 'import') return renderUpload(el);
  if (page === 'extract') return renderExtract(el, id);
  if (page === 'review') return renderReview(el, id);
  if (page === 'export') return renderExport(el);
  return renderDataHub(el);
}

const importCrumbs = (label) => `<nav class="importCrumbs" aria-label="Breadcrumb"><a href="#/data">Import and Export</a><span>›</span><span>${esc(label)}</span></nav>`;
const kb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const when = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const FORMAT_BY_LABEL = Object.fromEntries(Object.entries(FORMATS).map(([k, v]) => [v.toLowerCase(), k]));
const formatKey = (raw) => (FORMATS[raw] ? raw : FORMAT_BY_LABEL[String(raw || '').toLowerCase()] || 'qa');
const debounce = (fn, ms = 600) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

// ------------------------------------------------------------------ hub
async function renderDataHub(el) {
  const imports = await listImports();
  const rows = [];
  for (const i of imports) {
    const drafts = (await getDrafts(i.extractId)).length;
    rows.push(`<li class="row">
      <a class="row-main" href="${href('data', 'extract', i.extractId)}"><span class="row-title">${esc(i.name)}</span>
        <span class="sub">${esc(i.kind)} · ${kb(i.size)} · added ${esc(when(i.addedAt))} · ${i.originalKept ? 'original kept' : 'original deleted'}${drafts ? ` · ${drafts} draft cards` : ''}</span></a>
      <span class="row-actions">${drafts ? `<a class="btn-small" style="text-decoration:none;display:inline-flex;align-items:center" href="${href('data', 'review', i.extractId)}">Review cards</a>` : ''}
      <button type="button" class="btn-small" data-del="${esc(i.id)}">Remove</button></span></li>`);
  }
  el.innerHTML = `
    <header class="page-head"><h1>Import and Export</h1><p>Turn your own study material into flashcards, or export your cards.</p></header>
    <div class="dash-grid">
      <a class="card hub-link" href="#/data/import"><h2>Import study material</h2><p class="sub">Word, PowerPoint, Excel, CSV and text files</p></a>
      <a class="card hub-link" href="#/data/export"><h2>Export flashcards</h2><p class="sub">CSV, Excel, or print to PDF</p></a>
    </div>
    <h2 style="margin:1.5rem 0 .6rem">Your imports</h2>
    <ul class="list">${rows.join('') || '<li class="empty">Nothing imported yet.</li>'}</ul>`;
  el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Remove this import from the list? Cards you already saved are not affected.')) return;
    await deleteImport(b.dataset.del); renderDataHub(el);
  }));
}

// ------------------------------------------------------------------ upload
function renderUpload(el) {
  el.innerHTML = `${importCrumbs('Import')}
    <header class="page-head"><h1>Import study material</h1><p>Your file is read on this device. Nothing is uploaded.</p></header>
    <div class="card dropzone" id="drop">
      <p><strong>Choose a file</strong> or drop it here</p>
      <p class="sub">.docx, .pptx, .xlsx, .csv, .txt, .pdf, .jpg, .png (up to 25 MB). Scanned pages and photos are read with OCR.</p>
      <input id="file" type="file" accept="${ACCEPT}">
    </div>
    <p class="sub" id="status" role="status"></p><p class="form-error" id="err" role="alert"></p>`;
  const status = el.querySelector('#status'), err = el.querySelector('#err');
  async function handle(file) {
    err.textContent = '';
    if (needsOcrFlow(file.name)) {
      if (file.size > 25 * 1024 * 1024) { err.textContent = 'This file is larger than 25 MB. Split it into smaller files.'; return; }
      return startOcrImport(el, file, importCrumbs('Import'), () => renderUpload(el));
    }
    status.textContent = `Reading ${file.name}…`;
    try {
      const extraction = await extractFile(file);
      const { extract } = await saveImport(file, extraction);
      location.hash = href('data', 'extract', extract.id);
    } catch (e) { status.textContent = ''; err.textContent = e.message; }
  }
  el.querySelector('#file').addEventListener('change', (e) => { if (e.target.files[0]) handle(e.target.files[0]); });
  const drop = el.querySelector('#drop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) handle(e.dataTransfer.files[0]); });
}

// ------------------------------------------------------------------ extract: preview, correct, organise, generate
async function renderExtract(el, extractId) {
  const extract = await getExtract(extractId);
  const imp = extract && await getImport(extract.importId);
  if (!extract || !imp) { el.innerHTML = `${importCrumbs('Import')}<div class="card"><h2>Import not found</h2><p class="empty"><a href="#/data">Back</a></p></div>`; return; }
  const tree = await loadCurriculumTree();
  suggestForSections(extract, tree);
  await saveExtract(extract);
  const save = debounce(() => saveExtract(extract));
  const chapterById = new Map(tree.chapters.map((c) => [c.id, c]));
  const subjectOpts = (sel) => `<option value="">Choose subject</option>${tree.subjects.map((s) => `<option value="${esc(s.id)}" ${s.id === sel ? 'selected' : ''}>Class ${esc(s.classLevel)} · ${esc(s.name)}</option>`).join('')}`;
  const chapterOpts = (subj, sel) => `<option value="">Choose chapter</option>${tree.chapters.filter((c) => c.subjectId === subj).map((c) => `<option value="${esc(c.id)}" ${c.id === sel ? 'selected' : ''}>${esc((c.label ? c.label + ' · ' : '') + c.title)}</option>`).join('')}`;
  const topicOpts = (chap, sel) => `<option value="">No specific topic</option>${(chapterById.get(chap)?.topicItems || []).map((t) => `<option value="${esc(t.id)}" ${t.id === sel ? 'selected' : ''}>${esc(t.title)}</option>`).join('')}`;

  const orgHtml = (o, key, sug) => {
    const best = sug?.matches?.[0];
    const bc = best && chapterById.get(best.chapterId);
    const flag = !sug ? '' : sug.status === 'outside'
      ? '<span class="badge warn">Possibly outside the syllabus</span> This text does not match any chapter well. Choose a chapter yourself, or leave this section out.'
      : sug.status === 'uncertain' ? `<span class="badge warn">Uncertain match</span> Closest: ${esc(bc ? bc.subjectName + ' · ' + bc.title : '')} (${Math.round(best.score * 100)}%).`
      : `Suggested: ${esc(bc ? bc.subjectName + ' · ' + bc.title : '')} (match ${Math.round(best.score * 100)}%).`;
    return `<p class="sub">${flag}</p>
      <div class="form-grid">
        <div class="field"><label>Subject<select data-k="${key}" data-f="subjectId">${subjectOpts(o.subjectId)}</select></label></div>
        <div class="field"><label>Chapter<select data-k="${key}" data-f="chapterId">${chapterOpts(o.subjectId, o.chapterId)}</select></label></div>
        <div class="field"><label>Topic (optional)<select data-k="${key}" data-f="topicId">${topicOpts(o.chapterId, o.topicId)}</select></label></div>
      </div>
      <p>${o.confirmed ? '<span class="badge official">Confirmed</span>' : `<button type="button" class="btn-small" data-confirm="${key}" ${o.chapterId ? '' : 'disabled'}>Confirm this organisation</button>`}</p>`;
  };
  const sectionBadge = (s) => !s.include ? '<span class="badge">Left out</span>' : s.confirmed ? '<span class="badge official">Confirmed</span>' : '<span class="badge warn">Needs confirmation</span>';

  const sectionHtml = (s, i) => `
    <details class="sec" data-sec="${esc(s.id)}" ${i < 2 ? 'open' : ''}>
      <summary><input type="checkbox" class="inc" aria-label="Include ${esc(s.title)}" ${s.include ? 'checked' : ''}>
        <span class="sec-title">${esc(s.title)}</span> <span class="sub">${s.text.length.toLocaleString()} characters</span> <span data-badge>${sectionBadge(s)}</span></summary>
      <div class="sec-body">
        <div class="field"><label>Section title<input type="text" class="t-title" value="${esc(s.title)}" maxlength="160"></label></div>
        <div class="field"><label>Text. Correct any mistakes before generating.<textarea class="t-text" rows="9">${esc(s.text)}</textarea></label></div>
        <div data-org>${orgHtml(s, s.id, s.suggestion)}</div>
      </div></details>`;

  const tableBlock = extract.table ? (() => { extract.tableOrg ||= { subjectId: '', chapterId: '', topicId: '', confirmed: false }; return `
    <section class="card" id="table-box"><h2>Question-and-answer pairs found</h2>
      <p class="sub">${extract.table.length} rows have Question and Answer columns. You can turn them into cards directly, without AI. You will review them first.</p>
      <div data-org>${orgHtml(extract.tableOrg, '__table', null)}</div>
      <p><button type="button" class="btn" id="table-import" ${extract.tableOrg.confirmed ? '' : 'disabled'}>Create ${extract.table.length} draft cards</button></p>
    </section>`; })() : '';

  el.innerHTML = `${importCrumbs(imp.name)}
    <header class="page-head"><h1>${esc(imp.name)}</h1><p>${esc(imp.kind)} · ${kb(imp.size)} · ${extract.sections.length} sections</p></header>
    <div class="card" id="orig">
      <p class="sub">${imp.originalKept ? 'The original file is kept separately from the extracted text below.' : 'The original file was deleted. The extracted text below is kept.'}</p>
      ${imp.originalKept ? '<p><button type="button" class="btn-small" id="del-orig">Delete original file</button></p>' : ''}
    </div>
    ${extract.warnings.map((w) => `<p class="notice">${esc(w)}</p>`).join('')}
    ${tableBlock}
    <h2 style="margin:1.25rem 0 .5rem">Sections</h2>
    <p class="sub">Check the text, then confirm where each section belongs. Untick sections you do not want.</p>
    <div id="sections">${extract.sections.map(sectionHtml).join('') || '<p class="empty">No text sections. Use the question-and-answer import above.</p>'}</div>

    <section class="card" id="gen" style="margin-top:1.25rem"><h2>Generate flashcards with AI</h2>
      <div class="field"><span class="label">Type</span><div class="seg" role="radiogroup" aria-label="Generation type">
        ${Object.entries(MODES).map(([k, m]) => `<label><input type="radio" name="mode" value="${k}" ${k === 'essential' ? 'checked' : ''}><span>${esc(m.label)}</span></label>`).join('')}</div>
        <p class="sub" id="mode-help"></p></div>
      <div class="field"><label for="prov">AI provider</label><select id="prov"></select><p class="sub" id="prov-note"></p></div>
      <p class="sub">Free AI services have limits and can be unavailable. Generated cards are only drafts. Nothing is saved as a flashcard until you approve it. AI can make mistakes, so check every card.</p>
      <p class="form-error" id="gen-block" role="alert"></p>
      <div class="rate"><button type="button" class="btn" id="go">Generate flashcards</button><button type="button" class="btn-quiet" id="stop" hidden>Stop</button></div>
      <div class="meter" id="gen-meter" hidden><span style="width:0"></span></div>
      <p class="sub" id="gen-status" role="status"></p><p class="form-error" id="gen-err" role="alert"></p>
      <p id="gen-done"></p>
    </section>`;

  // ---- wiring: deleting the original
  el.querySelector('#del-orig')?.addEventListener('click', async () => {
    if (!confirm('Delete the original file? The extracted text stays.')) return;
    await deleteOriginal(imp.id); renderExtract(el, extractId);
  });

  // ---- wiring: section text, title, include, organisation
  const find = (id) => id === '__table' ? extract.tableOrg : extract.sections.find((s) => s.id === id);
  const secEl = el.querySelector('#sections');
  secEl.addEventListener('input', (e) => {
    const d = e.target.closest('[data-sec]'); if (!d) return;
    const s = find(d.dataset.sec);
    if (e.target.classList.contains('t-text')) { s.text = e.target.value; d.querySelector('.sub').textContent = s.text.length.toLocaleString() + ' characters'; }
    else if (e.target.classList.contains('t-title')) { s.title = e.target.value; d.querySelector('.sec-title').textContent = s.title; }
    save(); refreshGen();
  });
  secEl.addEventListener('click', (e) => { if (e.target.classList.contains('inc')) e.stopPropagation(); });
  secEl.addEventListener('change', (e) => {
    const d = e.target.closest('[data-sec]'); if (!d) return;
    if (e.target.classList.contains('inc')) { const s = find(d.dataset.sec); s.include = e.target.checked; d.querySelector('[data-badge]').innerHTML = sectionBadge(s); save(); refreshGen(); }
  });
  function orgChange(e, box, getKey, sug) {
    const sel = e.target.closest('select[data-k]'); if (!sel) return false;
    const o = find(sel.dataset.k); const f = sel.dataset.f;
    o[f] = sel.value;
    if (f === 'subjectId') { o.chapterId = ''; o.topicId = ''; }
    if (f === 'chapterId') o.topicId = '';
    if (o.subjectId && o.chapterId) o.confirmed = true; else o.confirmed = false; // choosing it yourself counts as confirming
    box.querySelector('[data-org]').innerHTML = orgHtml(o, sel.dataset.k, sug);
    const d = box.closest('[data-sec]') || box; const badge = d.querySelector('[data-badge]'); if (badge && o.include !== undefined) badge.innerHTML = sectionBadge(o);
    save(); refreshGen(); refreshTable(); return true;
  }
  secEl.addEventListener('change', (e) => { const d = e.target.closest('[data-sec]'); if (d && e.target.matches('select')) orgChange(e, d, null, find(d.dataset.sec).suggestion); });
  const confirmHandler = (e) => {
    const b = e.target.closest('[data-confirm]'); if (!b) return;
    const o = find(b.dataset.confirm); if (!o.chapterId) return;
    o.confirmed = true;
    const host = b.closest('[data-sec]') || el.querySelector('#table-box');
    host.querySelector('[data-org]').innerHTML = orgHtml(o, b.dataset.confirm, o.suggestion || null);
    const badge = host.querySelector('[data-badge]'); if (badge && o.include !== undefined) badge.innerHTML = sectionBadge(o);
    save(); refreshGen(); refreshTable();
  };
  secEl.addEventListener('click', confirmHandler);
  const tbox = el.querySelector('#table-box');
  if (tbox) {
    tbox.addEventListener('change', (e) => orgChange(e, tbox, null, null));
    tbox.addEventListener('click', confirmHandler);
    el.querySelector('#table-import').addEventListener('click', async () => {
      const o = extract.tableOrg;
      const drafts = await getDrafts(extractId);
      for (const r of extract.table) {
        const c = sanitizeCard({ format: formatKey(r.format), question: r.question, answer: r.answer, explanation: r.explanation, hint: r.hint });
        if (c) drafts.push({ id: crypto.randomUUID ? crypto.randomUUID() : String(Math.random()), sectionId: '__table', subjectId: o.subjectId, chapterId: o.chapterId, topicId: o.topicId || '', ...c, source: 'Imported from file', sourceNote: imp.name, approved: true });
      }
      await saveDrafts(extractId, drafts); location.hash = href('data', 'review', extractId);
    });
  }
  function refreshTable() { const b = el.querySelector('#table-import'); if (b) b.disabled = !extract.tableOrg?.confirmed; }

  // ---- generation panel
  const modeHelp = () => { el.querySelector('#mode-help').textContent = MODES[el.querySelector('input[name=mode]:checked').value].help; };
  el.querySelectorAll('input[name=mode]').forEach((r) => r.addEventListener('change', modeHelp)); modeHelp();
  const provs = await listProviders();
  const pref = getSetting('aiProvider');
  const prov = el.querySelector('#prov');
  prov.innerHTML = `<option value="auto" ${pref === 'auto' ? 'selected' : ''}>Automatic (try each free provider)</option>` + provs.map((p) => `<option value="${esc(p.id)}" ${pref === p.id ? 'selected' : ''}>${esc(p.label)}${p.available ? '' : ' (not available here)'}</option>`).join('');
  const provNote = () => { const p = provs.find((x) => x.id === prov.value); el.querySelector('#prov-note').textContent = p ? p.note : 'If one free provider is busy or unavailable, the next is tried.'; };
  prov.addEventListener('change', () => { setSetting('aiProvider', prov.value); provNote(); }); provNote();

  function refreshGen() {
    const chosen = extract.sections.filter((s) => s.include && s.text.trim());
    const unconfirmed = chosen.filter((s) => !s.confirmed);
    const msg = !chosen.length ? 'Tick at least one section.' : unconfirmed.length ? `Confirm the organisation of ${unconfirmed.length} section${unconfirmed.length === 1 ? '' : 's'} first.` : '';
    el.querySelector('#gen-block').textContent = msg; el.querySelector('#go').disabled = !!msg;
  }
  refreshGen();

  let ctl = null;
  el.querySelector('#stop').addEventListener('click', () => ctl && ctl.abort());
  el.querySelector('#go').addEventListener('click', async () => {
    const chosen = extract.sections.filter((s) => s.include && s.text.trim() && s.confirmed).map((s) => {
      const c = chapterById.get(s.chapterId);
      return { ...s, classLevel: c?.classLevel || '11', subjectName: c?.subjectName || '', chapterTitle: c?.title || '' };
    });
    const go = el.querySelector('#go'), stop = el.querySelector('#stop'), meter = el.querySelector('#gen-meter');
    const status = el.querySelector('#gen-status'), err = el.querySelector('#gen-err'), done = el.querySelector('#gen-done');
    err.textContent = ''; done.innerHTML = ''; go.disabled = true; stop.hidden = false; meter.hidden = false;
    ctl = new AbortController();
    const drafts = await getDrafts(extractId);
    const result = await generateCards({
      sections: chosen, mode: el.querySelector('input[name=mode]:checked').value, preference: prov.value, filename: imp.name, signal: ctl.signal,
      onProgress: (p) => { status.textContent = p.done < p.total ? `Working on part ${p.done + 1} of ${p.total}${p.section ? ': ' + p.section : ''}…` : 'Finished.'; meter.firstElementChild.style.width = (p.total ? (p.done / p.total) * 100 : 0) + '%'; },
      onCards: async (fresh) => { drafts.push(...fresh); await saveDrafts(extractId, drafts); },
    });
    go.disabled = false; stop.hidden = true;
    if (result.error && result.error.code !== 'cancelled') {
      err.textContent = `${result.error.message} ${result.cards.length ? 'Cards made so far were kept.' : ''} You can try again later, choose another provider, or add cards by hand or from a Question/Answer spreadsheet.`;
    }
    if (result.warnings.length) status.textContent = result.warnings.join(' ');
    if (result.cards.length) done.innerHTML = `<strong>${result.cards.length} draft cards made</strong>${result.provider ? ' using ' + esc(result.provider) : ''}. <a class="btn" style="text-decoration:none" href="${href('data', 'review', extractId)}">Review and approve</a>`;
    else if (!result.error) done.textContent = 'The AI found nothing to turn into cards in these sections.';
  });
}

// ------------------------------------------------------------------ review and approve
async function renderReview(el, extractId) {
  const extract = await getExtract(extractId);
  const imp = extract && await getImport(extract.importId);
  if (!extract || !imp) { el.innerHTML = `${importCrumbs('Review')}<div class="card"><h2>Import not found</h2></div>`; return; }
  let drafts = await getDrafts(extractId);
  const tree = await loadCurriculumTree();
  const chapterName = new Map(tree.chapters.map((c) => [c.id, `${c.subjectName} · ${(c.label ? c.label + ' · ' : '') + c.title}`]));
  const existing = [...(await listCards({ status: 'active' })), ...(await listCards({ status: 'retired' }))];
  const persist = debounce(() => saveDrafts(extractId, drafts), 500);
  let message = '';

  function draw() {
    const dups = findDuplicates(drafts, existing);
    const approved = drafts.filter((d) => d.approved).length;
    el.innerHTML = `${importCrumbs('Review cards')}
      <header class="page-head"><h1>Review generated cards</h1><p>${esc(imp.name)} · ${drafts.length} drafts. Nothing is saved as a flashcard until you save the approved ones.</p></header>
      ${message ? `<p class="notice" role="status">${message}</p>` : ''}
      <div class="session-tools"><button type="button" class="btn-small" id="all">Approve all</button><button type="button" class="btn-small" id="none">Approve none</button>
        <button type="button" class="btn" id="save" ${approved ? '' : 'disabled'}>Save ${approved} approved card${approved === 1 ? '' : 's'}</button></div>
      <p class="form-error" id="err" role="alert"></p>
      <ul class="list" style="margin-top:1rem">${drafts.map((d, i) => draftHtml(d, i, dups[i])).join('') || '<li class="empty">No draft cards. Generate some from the import page.</li>'}</ul>`;
    wire(dups);
  }

  function draftHtml(d, i, dup) {
    const where = dup?.where === 'existing' ? 'a card you already have' : 'an earlier draft in this batch';
    const dupBlock = dup ? `<div class="dup" role="group" aria-label="Possible duplicate">
        <p><span class="badge warn">${dup.kind === 'exact' ? 'Exact duplicate' : 'Similar card'}</span> Matches ${where}: “${esc(dup.matchQuestion.slice(0, 120))}”</p>
        <div class="seg" role="radiogroup" aria-label="What to do">
          <label><input type="radio" name="dup-${i}" value="keep" ${d.dupChoice === 'keep' ? 'checked' : ''}><span>Keep both</span></label>
          ${dup.where === 'existing' ? `<label><input type="radio" name="dup-${i}" value="merge" ${d.dupChoice === 'merge' ? 'checked' : ''}><span>Merge into existing</span></label>` : ''}
          <label><input type="radio" name="dup-${i}" value="discard" ${d.dupChoice === 'discard' ? 'checked' : ''}><span>Discard this one</span></label>
        </div></div>` : '';
    return `<li class="card draft" data-i="${i}">
      <label class="approve"><input type="checkbox" class="ap" ${d.approved ? 'checked' : ''}> Approve</label>
      <span class="sub">${esc(chapterName.get(d.chapterId) || '')} · ${esc(d.sourceNote)}</span>
      ${dupBlock}
      <div class="form-grid">
        <div class="field"><label>Format<select class="f-format" data-f="format">${Object.entries(FORMATS).filter(([k]) => k !== 'image').map(([k, v]) => `<option value="${k}" ${k === d.format ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label></div>
      </div>
      <div class="field"><label>Question<textarea data-f="question" rows="2">${esc(d.question)}</textarea></label></div>
      <div class="field"><label>Answer<textarea data-f="answer" rows="3">${esc(d.answer)}</textarea></label></div>
      <div class="field"><label>Explanation<textarea data-f="explanation" rows="2">${esc(d.explanation)}</textarea></label></div>
      <div class="field"><label>Hint<textarea data-f="hint" rows="1">${esc(d.hint)}</textarea></label></div>
      ${/[$_]/.test(d.question + d.answer) ? `<div class="preview">${renderRich(d.question)}<hr>${renderRich(d.answer)}</div>` : ''}
      <p><button type="button" class="btn-small" data-remove>Delete this draft</button></p></li>`;
  }

  function wire(dups) {
    const list = el.querySelector('.list');
    list.addEventListener('input', (e) => { const li = e.target.closest('[data-i]'); if (!li || !e.target.dataset.f) return; drafts[Number(li.dataset.i)][e.target.dataset.f] = e.target.value; persist(); });
    list.addEventListener('change', (e) => {
      const li = e.target.closest('[data-i]'); if (!li) return; const d = drafts[Number(li.dataset.i)];
      if (e.target.classList.contains('ap')) { d.approved = e.target.checked; persist(); updateSave(); }
      else if (e.target.name?.startsWith('dup-')) { d.dupChoice = e.target.value; persist(); }
      else if (e.target.dataset.f === 'format') { d.format = e.target.value; persist(); }
    });
    list.addEventListener('click', async (e) => {
      if (!e.target.matches('[data-remove]')) return;
      drafts.splice(Number(e.target.closest('[data-i]').dataset.i), 1); await saveDrafts(extractId, drafts); draw();
    });
    el.querySelector('#all')?.addEventListener('click', () => { drafts.forEach((d) => { d.approved = true; }); persist(); draw(); });
    el.querySelector('#none')?.addEventListener('click', () => { drafts.forEach((d) => { d.approved = false; }); persist(); draw(); });
    function updateSave() { const n = drafts.filter((d) => d.approved).length; const b = el.querySelector('#save'); b.disabled = !n; b.textContent = `Save ${n} approved card${n === 1 ? '' : 's'}`; }
    el.querySelector('#save').addEventListener('click', async () => {
      const err = el.querySelector('#err'); err.textContent = '';
      const pending = drafts.map((d, i) => ({ d, dup: dups[i] })).filter(({ d, dup }) => d.approved && dup && !d.dupChoice);
      if (pending.length) { err.textContent = `${pending.length} approved card${pending.length === 1 ? ' is a possible duplicate' : 's are possible duplicates'}. Choose what to do with ${pending.length === 1 ? 'it' : 'each'} first.`; return; }
      let saved = 0, merged = 0, discarded = 0; const failures = []; const remaining = [];
      for (let i = 0; i < drafts.length; i++) {
        const d = drafts[i], dup = dups[i];
        if (!d.approved) { remaining.push(d); continue; }
        try {
          if (dup && d.dupChoice === 'discard') { discarded++; continue; }
          if (dup && d.dupChoice === 'merge' && dup.where === 'existing') { await mergeIntoExisting(dup.matchId, d); merged++; continue; }
          await createCard({ subjectId: d.subjectId, chapterId: d.chapterId, topicId: d.topicId, format: d.format, question: d.question, answer: d.answer, explanation: d.explanation, hint: d.hint, source: d.source, sourceNote: d.sourceNote });
          saved++;
        } catch (ex) { failures.push(`“${d.question.slice(0, 50)}”: ${ex.message}`); remaining.push(d); }
      }
      drafts = remaining; await saveDrafts(extractId, drafts);
      existing.push(...(await listCards({ status: 'active' })).filter((c) => !existing.some((x) => x.id === c.id)));
      message = `Saved ${saved} card${saved === 1 ? '' : 's'}${merged ? `, merged ${merged}` : ''}${discarded ? `, discarded ${discarded}` : ''}. <a href="#/flashcards/library">Open the library</a>.${failures.length ? '<br>Not saved: ' + esc(failures.join('; ')) : ''}`;
      draw();
    });
  }
  draw();
}

// ------------------------------------------------------------------ export
async function renderExport(el) {
  const tree = await loadCurriculumTree();
  let f = { subjectId: '', status: 'active' };
  async function draw() {
    const data = await buildExportRows({ subjectId: f.subjectId || undefined, status: f.status });
    el.innerHTML = `${importCrumbs('Export')}
      <header class="page-head"><h1>Export flashcards</h1><p>${data.rows.length} cards selected.</p></header>
      <div class="form-grid">
        <div class="field"><label for="x-sub">Subject</label><select id="x-sub"><option value="">All subjects</option>${tree.subjects.map((s) => `<option value="${esc(s.id)}" ${s.id === f.subjectId ? 'selected' : ''}>Class ${esc(s.classLevel)} · ${esc(s.name)}</option>`).join('')}</select></div>
        <div class="field"><label for="x-st">Cards</label><select id="x-st"><option value="active" ${f.status === 'active' ? 'selected' : ''}>Active cards</option><option value="retired" ${f.status === 'retired' ? 'selected' : ''}>Retired cards</option></select></div>
      </div>
      <div class="session-tools"><button type="button" class="btn" id="csv" ${data.rows.length ? '' : 'disabled'}>Download CSV</button>
        <button type="button" class="btn" id="xlsx" ${data.rows.length ? '' : 'disabled'}>Download Excel</button>
        <button type="button" class="btn" id="pdf" ${data.rows.length ? '' : 'disabled'}>Print / Save as PDF</button></div>
      <p class="sub">PDF uses your browser's print window: choose “Save as PDF” as the printer. Downloads go to your browser's download folder.</p>`;
    el.querySelector('#x-sub').addEventListener('change', (e) => { f.subjectId = e.target.value; draw(); });
    el.querySelector('#x-st').addEventListener('change', (e) => { f.status = e.target.value; draw(); });
    const stamp = new Date().toISOString().slice(0, 10);
    el.querySelector('#csv').addEventListener('click', () => downloadBlob(csvBlob(data), `flashcards-${stamp}.csv`));
    el.querySelector('#xlsx').addEventListener('click', () => downloadBlob(xlsxBlob(data), `flashcards-${stamp}.xlsx`));
    el.querySelector('#pdf').addEventListener('click', () => {
      document.getElementById('print-root')?.remove();
      const root = document.createElement('div'); root.id = 'print-root';
      root.innerHTML = `<h1>Flashcards</h1>` + data.cards.map((c, i) => `<section class="print-card"><p><strong>${i + 1}. ${renderRich(c.question)}</strong></p>${c.image ? `<img src="${c.image}" alt="">` : ''}<p>${renderRich(c.answer)}</p>${c.explanation ? `<p><em>Explanation:</em> ${renderRich(c.explanation)}</p>` : ''}${c.hint ? `<p><em>Hint:</em> ${renderRich(c.hint)}</p>` : ''}<p class="sub">${esc(c.source || '')}${c.sourceNote ? ' · ' + esc(c.sourceNote) : ''}</p></section>`).join('');
      document.body.appendChild(root);
      window.addEventListener('afterprint', () => root.remove(), { once: true });
      window.print();
    });
  }
  draw();
}
