// Examination mode screens for ONE attempt: taking the test (timer, typed or photographed answers), marking it, and the result.
import { listChapters, listSubjects } from '../data/curriculum-store.js';
import { getExamAttempt, saveExamAnswers, submitExam, markExamItem, finishExam } from '../data/exams.js';
import { examRemainingSec, examClock, examResult } from '../data/exam-calc.js';
import { prepareImage } from '../data/flashcards.js';
import { getSetting } from '../data/settings.js';
import { createOcr, ocrFilesStatus } from '../import/ocr.js';
import { getFeedback } from '../ai/answer-ai.js';
import { renderRich } from '../shell/math.js';
import { esc, href } from '../shell/util.js';

const erLink = 'text-decoration:none;display:inline-flex;align-items:center';
const erQuiet = `${erLink};padding:.4rem .9rem;min-height:44px;border-radius:var(--radius-sm)`;
export const erCrumbs = (label) => `<nav class="fmCrumbs" aria-label="Breadcrumb"><a href="#/exams">Examination Mode</a><span>›</span><span>${esc(label)}</span></nav>`;
export async function erChapterNames(subjectId) { const m = new Map(); for (const c of await listChapters(subjectId)) m.set(c.id, (c.label ? c.label + ' · ' : '') + c.title); return m; }
export const erMarks = (n) => `${n} mark${n === 1 ? '' : 's'}`;
const erNotFound = (el) => { el.innerHTML = `${erCrumbs('Not found')}<div class="card"><h2>Test not found</h2><p class="empty"><a href="#/exams">Back to Examination Mode</a></p></div>`; };
export const erWhen = (t) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

// ------------------------------------------------------------------ taking the test
export async function renderRun(el, id) {
  let a = await getExamAttempt(id);
  if (!a) return erNotFound(el);
  if (a.status !== 'running') { location.hash = a.status === 'marking' ? href('exams', 'mark', id) : href('exams', 'result', id); return; }
  if (examRemainingSec(a) <= 0) { await submitExam(id); location.hash = href('exams', 'mark', id); return; }
  const names = await erChapterNames(a.subjectId);
  let cur = 0; const pending = {}; let timer = null, ocr = null, finishing = false;
  const photoText = {};   // key -> true once OCR filled the text of an item
  const flush = async () => { const c = { ...pending }; for (const k of Object.keys(pending)) delete pending[k]; if (Object.keys(c).length) await saveExamAnswers(id, c); };
  const touch = (key, patch) => { pending[key] = { ...(pending[key] || {}), ...patch }; Object.assign(a.items.find((i) => i.key === key), patch); clearTimeout(touch.t); touch.t = setTimeout(flush, 500); };
  el.innerHTML = `${erCrumbs(a.title)}
    <div class="ex-bar"><strong>${esc(a.title)}</strong><span class="ex-timer" id="ex-timer" aria-label="Time left">--:--</span>
      <button type="button" class="btn" id="ex-finish">Finish test</button></div>
    <p class="sub" id="ex-saved" role="status">Your answers are saved as you write. The clock keeps running if you leave this page.</p>
    <nav class="ex-nav" id="ex-nav" aria-label="Questions"></nav>
    <div id="ex-q"></div>`;
  const $ = (s) => el.querySelector(s);
  const state = (i) => (i.answerText.trim() || i.answerImage ? 'done' : '') + (i.flagged ? ' flag' : '');
  function drawNav() { $('#ex-nav').innerHTML = a.items.map((it, n) => `<button type="button" class="ex-n ${state(it)} ${n === cur ? 'cur' : ''}" data-n="${n}" aria-label="Question ${n + 1}${it.answerText.trim() || it.answerImage ? ', answered' : ''}${it.flagged ? ', flagged' : ''}" ${n === cur ? 'aria-current="true"' : ''}>${n + 1}</button>`).join(''); }
  function drawQ() {
    const it = a.items[cur], first = a.items.findIndex((x) => x.section === it.section) === cur;
    $('#ex-q').innerHTML = `${it.section && first ? `<h2 class="part-head">${esc(it.section)}</h2>` : (it.section ? `<p class="sub">${esc(it.section)}</p>` : '')}
      <div class="card"><p class="sub">Question ${cur + 1} of ${a.items.length} · ${erMarks(it.marks)}${it.marksUnknown ? ' (no marks were saved, counted as 1)' : ''}${names.get(it.chapterId) ? ' · ' + esc(names.get(it.chapterId)) : ''}</p>
        <p class="q-text">${renderRich(it.text)}</p></div>
      <div class="card-form"><div class="field"><label for="ex-text">Your answer</label><textarea id="ex-text" rows="9" maxlength="6000">${esc(it.answerText)}</textarea></div>
        <details class="ex-photo" ${it.answerImage ? 'open' : ''}><summary>Add a photo of a handwritten answer</summary>
          <div class="field"><label for="ex-file">Photo</label><input type="file" id="ex-file" accept="image/*"></div>
          <img id="ex-prev" alt="Your photographed answer" ${it.answerImage ? `src="${esc(it.answerImage)}"` : 'hidden'} style="max-width:100%;max-height:320px;border:1px solid var(--line);border-radius:var(--radius-sm)">
          <div class="session-tools"><button type="button" class="btn-small" id="ex-ocr" ${it.answerImage ? '' : 'disabled'}>Read the text from my photo</button><button type="button" class="btn-quiet" id="ex-remove" ${it.answerImage ? '' : 'hidden'}>Remove photo</button></div>
          <p class="sub" id="ex-ocr-status" role="status"></p>
          <p class="notice">Handwriting is often read wrongly. Compare the text with your photo.</p>
          <label class="check" id="ex-checkwrap" ${it.answerImage && it.answerText.trim() ? '' : 'hidden'}><input type="checkbox" id="ex-checked" ${it.ocrChecked ? 'checked' : ''}> I have checked the text against my photo</label>
          <p class="form-error" id="ex-err" role="alert"></p></details>
        <div class="session-tools"><label class="check"><input type="checkbox" id="ex-flag" ${it.flagged ? 'checked' : ''}> Flag this question to come back to it</label></div>
        <div class="session-tools"><button type="button" class="btn-quiet" id="ex-prevq" ${cur === 0 ? 'disabled' : ''}>Previous</button><button type="button" class="btn-quiet" id="ex-nextq" ${cur === a.items.length - 1 ? 'disabled' : ''}>Next</button></div></div>`;
    const err = (m) => { $('#ex-err').textContent = m || ''; };
    $('#ex-text').addEventListener('input', (e) => { touch(it.key, { answerText: e.target.value, ocrChecked: it.answerImage ? false : null }); if (it.answerImage) { $('#ex-checked').checked = false; } $('#ex-checkwrap').hidden = !(it.answerImage && e.target.value.trim()); drawNav(); });
    $('#ex-flag').addEventListener('change', (e) => { touch(it.key, { flagged: e.target.checked }); drawNav(); });
    $('#ex-checked')?.addEventListener('change', (e) => touch(it.key, { ocrChecked: e.target.checked }));
    $('#ex-prevq').addEventListener('click', () => go(cur - 1)); $('#ex-nextq').addEventListener('click', () => go(cur + 1));
    $('#ex-file').addEventListener('change', async (e) => {
      err(''); const file = e.target.files[0]; if (!file) return;
      try { const img = await prepareImage(file, 1200, 0.8); touch(it.key, { answerImage: img, ocrConfidence: null, ocrChecked: false }); it._file = file; drawQ(); drawNav(); }
      catch (ex) { err(ex.message); }
    });
    $('#ex-remove').addEventListener('click', () => { touch(it.key, { answerImage: '', ocrConfidence: null, ocrChecked: null }); delete it._file; drawQ(); drawNav(); });
    $('#ex-ocr').addEventListener('click', async () => {
      err(''); const status = $('#ex-ocr-status'), file = it._file;
      if (!file) { err('Choose the photo again to read it. (A photo from before a reload cannot be read; type the text instead.)'); return; }
      if ($('#ex-text').value.trim() && !confirm('Replace the text above with the text read from the photo?')) return;
      $('#ex-ocr').disabled = true;
      try {
        status.textContent = 'Checking the OCR files…'; const files = await ocrFilesStatus();
        if (!files.ok) throw new Error(`The OCR files are missing from the website: ${files.missing.join(', ')}. You can still type your answer.`);
        status.textContent = 'Reading…'; ocr = await createOcr((m) => { if (m.status === 'recognizing text') status.textContent = `Reading… ${Math.round((m.progress || 0) * 100)}%`; });
        const r = await ocr.read(file); const text = r.text.trim();
        touch(it.key, { answerText: text, ocrConfidence: Math.round(r.confidence), ocrChecked: false });
        photoText[it.key] = true; $('#ex-text').value = text; $('#ex-checked').checked = false; $('#ex-checkwrap').hidden = !text;
        status.textContent = text ? `Done. The reader was ${Math.round(r.confidence)}% sure. Check every line.` : 'No text could be read. Type your answer instead.'; drawNav();
      } catch (ex) { status.textContent = ''; err(`The photo could not be read: ${ex.message}`); }
      finally { try { await ocr?.stop(); } catch { /* ignore */ } ocr = null; $('#ex-ocr').disabled = false; }
    });
  }
  function go(n) { cur = Math.max(0, Math.min(a.items.length - 1, n)); drawNav(); drawQ(); }
  $('#ex-nav').addEventListener('click', (e) => { const b = e.target.closest('[data-n]'); if (b) go(Number(b.dataset.n)); });
  async function finish(auto) {
    if (finishing) return; finishing = true; clearInterval(timer);
    await flush(); await submitExam(id); location.hash = href('exams', 'mark', id);
  }
  $('#ex-finish').addEventListener('click', async () => {
    const blank = a.items.filter((i) => !i.answerText.trim() && !i.answerImage).length, unchecked = a.items.filter((i) => i.answerImage && i.answerText.trim() && !i.ocrChecked).length;
    const msg = [blank ? `${blank} question${blank === 1 ? ' has' : 's have'} no answer.` : '', unchecked ? `${unchecked} photographed answer${unchecked === 1 ? ' has' : 's have'} text you have not checked against the photo.` : ''].filter(Boolean).join(' ');
    if (confirm(`${msg ? msg + ' ' : ''}Finish the test now? You cannot change your answers after this.`)) finish(false);
  });
  const tick = () => { if (!el.isConnected) { clearInterval(timer); return; } const left = examRemainingSec(a); $('#ex-timer').textContent = examClock(left); $('#ex-timer').classList.toggle('low', left <= 300); if (left <= 0) finish(true); };
  timer = setInterval(tick, 1000); tick();
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  window.addEventListener('hashchange', () => { clearInterval(timer); flush(); }, { once: true });
  go(0);
}

// ------------------------------------------------------------------ marking
export async function renderMark(el, id) {
  let a = await getExamAttempt(id);
  if (!a) return erNotFound(el);
  if (a.status === 'running') { location.hash = href('exams', 'run', id); return; }
  if (a.status === 'done') { location.hash = href('exams', 'result', id); return; }
  const names = await erChapterNames(a.subjectId);
  const subject = [...await listSubjects('11'), ...await listSubjects('12')].find((s) => s.id === a.subjectId);
  const used = Math.max(0, Math.round((a.submittedAt - a.startedAt) / 1000));
  el.innerHTML = `${erCrumbs('Marking')}
    <header class="page-head"><h1>Mark your test</h1><p>${esc(a.title)} · time used ${examClock(used)} of ${examClock(a.durationSec)}. Check each answer against the original answer from its source and give your marks.</p></header>
    <p class="notice">Questions without an official answer saved are <strong>self-marked</strong>. The result says how many were marked against an official answer and how many were self-marked.</p>
    <p class="sub" id="mk-progress" role="status"></p>
    <div id="mk-items"></div>
    <p class="form-error" id="mk-err" role="alert"></p>
    <div class="session-tools"><button type="button" class="btn" id="mk-finish" disabled>Finish marking and see the result</button></div>`;
  const $ = (s) => el.querySelector(s);
  const done = () => a.items.filter((i) => Number.isFinite(i.awarded)).length;
  const refresh = () => { $('#mk-progress').textContent = `${done()} of ${a.items.length} marked.`; $('#mk-finish').disabled = done() < a.items.length; };
  $('#mk-items').innerHTML = a.items.map((it, n) => `
    <section class="card mk-item" data-key="${esc(it.key)}"><p class="sub">Question ${n + 1} · ${erMarks(it.marks)}${names.get(it.chapterId) ? ' · ' + esc(names.get(it.chapterId)) : ''} · ${esc(it.source)}</p>
      <p class="q-text">${renderRich(it.text)}</p>
      <h3 class="part-head">What you wrote</h3>
      ${it.answerImage ? `<img src="${esc(it.answerImage)}" alt="Your photographed answer" style="max-width:100%;max-height:320px;border:1px solid var(--line);border-radius:var(--radius-sm)">` : ''}
      ${it.answerText.trim() ? `<p>${renderRich(it.answerText)}</p>` : (it.answerImage ? '' : '<p class="empty">Not answered. This gets 0 marks.</p>')}
      ${it.answerImage && it.answerText.trim() && !it.ocrChecked ? '<p class="sub">The text of this photographed answer was not checked against the photo.</p>' : ''}
      ${it.markedBy === 'unanswered' ? '' : `
      <div class="official-box card"><h3 class="part-head">${it.type === 'card' ? 'Answer on your flashcard' : (it.officialAnswer ? 'Original answer from your source' : 'Official answer')}</h3>
        ${it.officialAnswer ? `<p>${renderRich(it.officialAnswer)}</p>` : '<p class="empty">No official answer was saved with this question, so you are marking it yourself.</p>'}</div>
      ${it.type === 'card'
        ? `<div class="session-tools" role="group" aria-label="Was your answer right?"><button type="button" class="btn-small" data-ok="1" aria-pressed="${it.correct === true}">I got it right</button><button type="button" class="btn-small" data-ok="0" aria-pressed="${it.correct === false}">I got it wrong</button></div>`
        : `<div class="field"><label for="mk-${n}">Marks you give (0 to ${it.marks}) · ${it.officialAnswer ? 'marked against the official answer' : 'self-marked'}</label><input type="number" id="mk-${n}" data-mark min="0" max="${it.marks}" step="0.5" inputmode="decimal" value="${Number.isFinite(it.awarded) ? it.awarded : ''}" style="max-width:8rem;min-height:44px">
          </div>${it.answerText.trim() ? `<div class="session-tools"><button type="button" class="btn-quiet" data-ai>Ask the AI for an indicative mark</button></div><div class="ai-feedback card" data-aibox hidden></div>` : ''}`}`}
      <p class="form-error" data-err role="alert"></p></section>`).join('');
  refresh();
  const itemOf = (node) => a.items.find((x) => x.key === node.closest('.mk-item').dataset.key);
  el.addEventListener('change', async (e) => {
    const inp = e.target.closest('[data-mark]'); if (!inp) return;
    const it = itemOf(inp), err = inp.closest('.mk-item').querySelector('[data-err]'); err.textContent = '';
    try { a = await markExamItem(id, it.key, inp.value); refresh(); } catch (ex) { err.textContent = ex.message; }
  });
  el.addEventListener('click', async (e) => {
    const ok = e.target.closest('[data-ok]');
    if (ok) {
      const it = itemOf(ok); a = await markExamItem(id, it.key, ok.dataset.ok === '1');
      ok.parentNode.querySelectorAll('[data-ok]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.ok === '1') === (ok.dataset.ok === '1')))); refresh(); return;
    }
    const ai = e.target.closest('[data-ai]');
    if (ai) {
      const sec = ai.closest('.mk-item'), it = itemOf(ai), box = sec.querySelector('[data-aibox]'), err = sec.querySelector('[data-err]'); err.textContent = ''; ai.disabled = true; box.hidden = false; box.textContent = 'Asking the free AI…';
      try {
        const r = await getFeedback({ question: it.text, officialAnswer: it.officialAnswer, answer: it.answerText, marks: it.marksUnknown ? null : it.marks, classLevel: subject?.classLevel, subjectName: subject?.name, preference: getSetting('aiProvider') || 'auto' });
        box.innerHTML = `<p><span class="badge warn">Indicative, not official marking</span></p>${r.outOf ? `<p>Suggested mark: <strong>${r.mark} / ${r.outOf}</strong>. You decide the mark above.</p>` : '<p class="sub">No mark is suggested for this question.</p>'}
          ${r.covered.length ? `<p><strong>Points you covered</strong></p><ul>${r.covered.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${r.missed.length ? `<p><strong>Points to add or fix</strong></p><ul>${r.missed.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
          ${r.comment ? `<p>${esc(r.comment)}</p>` : ''}${r.hadOfficial ? '' : '<p class="notice">No official answer was saved, so this was judged only against the question.</p>'}<p class="sub">Made by ${esc(r.provider)}. It can be wrong and it is not saved.</p>`;
      } catch (ex) { box.hidden = true; err.textContent = `Feedback could not be made: ${ex.message}`; }
      finally { ai.disabled = false; }
    }
  });
  $('#mk-finish').addEventListener('click', async () => {
    $('#mk-err').textContent = ''; $('#mk-finish').disabled = true;
    try { await finishExam(id); location.hash = href('exams', 'result', id); } catch (ex) { $('#mk-err').textContent = ex.message; refresh(); }
  });
}

// ------------------------------------------------------------------ result
export async function renderResult(el, id) {
  const a = await getExamAttempt(id);
  if (!a) return erNotFound(el);
  if (a.status !== 'done') { location.hash = a.status === 'running' ? href('exams', 'run', id) : href('exams', 'mark', id); return; }
  const names = await erChapterNames(a.subjectId), r = examResult(a);
  const row = (c, nameOf) => `<tr><td>${esc(nameOf(c.key))}</td><td>${c.got} / ${c.total}</td><td>${c.pct}%</td></tr>`;
  const qtype = (k) => ({ mcq: 'Multiple choice', short: 'Short answer', long: 'Long answer', case: 'Case-based', card: 'Flashcard question' }[k] || k);
  const how = r.self === 0 && r.unanswered === 0 ? 'Every question was marked against an original answer from its source.'
    : `${r.official} marked against an original answer from its source, ${r.self} self-marked${r.unanswered ? `, ${r.unanswered} not answered` : ''}.`;
  el.innerHTML = `${erCrumbs('Result')}
    <header class="page-head"><h1>${esc(a.title)}</h1><p>${esc(erWhen(a.startedAt))}</p></header>
    <section class="card"><p class="ex-score"><strong>${r.score} / ${r.total}</strong> marks · ${r.pct}%</p>
      <p class="sub">Time used ${r.timeUsedSec !== null ? examClock(r.timeUsedSec) : '—'} of ${examClock(a.durationSec)}.</p>
      ${a.verification ? `<p>${a.verification.state === 'verified' ? `<span class="badge official">Verified paper</span> ${esc(a.verification.source)}` : `<span class="badge warn">${a.verification.state === 'stale' ? 'Questions changed since this paper was verified' : 'Practice paper (not verified)'}</span>`}</p>` : ''}
      <p class="sub">${esc(how)}</p>
      ${a.kind === 'cards' ? `<p class="sub">Your flashcard boxes were updated for ${a.leitnerUpdated} card${a.leitnerUpdated === 1 ? '' : 's'} by the Leitner rules.</p>` : ''}</section>
    <h2 class="part-head">By chapter</h2><div class="table-wrap"><table class="ex-table"><thead><tr><th>Chapter</th><th>Marks</th><th>Score</th></tr></thead><tbody>${r.byChapter.sort((x, y) => x.pct - y.pct).map((c) => row(c, (k) => names.get(k) || 'No chapter')).join('')}</tbody></table></div>
    <h2 class="part-head">By type of question</h2><div class="table-wrap"><table class="ex-table"><thead><tr><th>Type</th><th>Marks</th><th>Score</th></tr></thead><tbody>${r.byType.map((c) => row(c, qtype)).join('')}</tbody></table></div>
    <h2 class="part-head">Where you lost marks</h2>
    ${r.lost.length ? `<ul class="list">${r.lost.map((l) => `<li class="row"><div class="row-main plain"><span class="q-text">${renderRich(l.text.length > 240 ? l.text.slice(0, 240) + '…' : l.text)}</span><span class="sub">${l.got} / ${l.marks} · ${esc(names.get(l.chapterId) || '')}</span></div></li>`).join('')}</ul>` : '<p class="empty">You got every mark.</p>'}
    <div class="session-tools"><a class="btn" href="#/exams/history" style="${erLink}">Compare with another attempt</a><a class="btn-quiet" href="#/exams" style="${erQuiet}">Examination Mode</a></div>`;
}
