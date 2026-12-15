// Examination Mode: home, test set-up (from the three flashcard boxes or from the Question Bank), papers, history and comparison.
// The attempt screens (taking, marking, result) are in exam-run.js. Nothing here writes questions or papers for the student.
import { listChapters } from '../data/curriculum-store.js';
import { listCards, boxCounts } from '../data/flashcards.js';
import { selectSession } from '../data/leitner.js';
import { listQuestions, Q_SOURCES, Q_TYPES } from '../data/questions.js';
import { createPaper, updatePaper, getPaper, listPapers, softDeletePaper, questionMapAll, paperVerification, startExam, listExamAttempts, getExamAttempt, examCardItem, examQuestionItem } from '../data/exams.js';
import { examPick, examResult, examCompare, examClock } from '../data/exam-calc.js';
import { allSubjects } from './card-form.js';
import { renderRun, renderMark, renderResult, erCrumbs, erChapterNames, erWhen, erMarks } from './exam-run.js';
import { renderRich } from '../shell/math.js';
import { esc, href } from '../shell/util.js';

const exOpts = (items, selected, blank) => (blank ? `<option value="">${esc(blank)}</option>` : '') + items.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(selected) ? 'selected' : ''}>${esc(l)}</option>`).join('');
const exLink = 'text-decoration:none;display:inline-flex;align-items:center';
const exQuiet = `${exLink};padding:.4rem .9rem;min-height:44px;border-radius:var(--radius-sm)`;
const exSubjectOpts = (subjects) => subjects.map((s) => [s.id, `Class ${s.classLevel} · ${s.name}`]);
const exStatusText = { running: 'Not finished', marking: 'Waiting to be marked', done: 'Done' };

export async function renderExams(el, section, params = []) {
  const [page, a, b] = params;
  if (page === 'run') return renderRun(el, a);
  if (page === 'mark') return renderMark(el, a);
  if (page === 'result') return renderResult(el, a);
  if (page === 'cards') return exSetupCards(el);
  if (page === 'bank') return exSetupBank(el);
  if (page === 'papers') return exPapers(el);
  if (page === 'paper') return a === 'new' || a === 'edit' ? exPaperForm(el, a === 'edit' ? b : null) : exPaperStart(el, a);
  if (page === 'history') return exHistory(el);
  if (page === 'compare') return exCompare(el, a, b);
  return exHome(el);
}

// ------------------------------------------------------------------ home
async function exHome(el) {
  const open = (await listExamAttempts()).filter((x) => x.status !== 'done');
  el.innerHTML = `<header class="page-head"><h1>Examination Mode</h1><p>Timed tests from your flashcards, your Question Bank, or a paper you build.</p></header>
    ${open.length ? `<section class="card"><h2>Unfinished</h2><ul class="list">${open.map((x) => `<li class="row"><a class="row-main" href="${href('exams', x.status === 'running' ? 'run' : 'mark', x.id)}"><span class="row-title">${esc(x.title)}</span><span class="sub">${esc(erWhen(x.startedAt))} · ${exStatusText[x.status]}</span></a></li>`).join('')}</ul></section>` : ''}
    <div class="dash-grid">
      <a class="card ex-tile" href="#/exams/cards"><h2>Test from my flashcard boxes</h2><p class="sub">Questions picked from Box 1, 2 and 3. Your boxes move by the Leitner rules when you finish.</p></a>
      <a class="card ex-tile" href="#/exams/bank"><h2>Test from my Question Bank</h2><p class="sub">Questions you saved with their source.</p></a>
      <a class="card ex-tile" href="#/exams/papers"><h2>Papers</h2><p class="sub">Build a paper from your Question Bank. It is “Verified” only after you check it against the printed paper.</p></a>
      <a class="card ex-tile" href="#/exams/history"><h2>Attempt history</h2><p class="sub">Every attempt you have made, and a way to compare two of them.</p></a>
    </div>`;
}

// ------------------------------------------------------------------ set up: flashcard boxes
async function exSetupCards(el) {
  const subjects = await allSubjects();
  const f = { subjectId: subjects[0]?.id || '', chapterId: '', boxes: [1, 2, 3], count: 10, minutes: 15 };
  async function draw() {
    const chapters = f.subjectId ? await listChapters(f.subjectId) : [];
    const counts = await boxCounts({ subjectId: f.subjectId, chapterId: f.chapterId });
    el.innerHTML = `${erCrumbs('Test from my flashcard boxes')}
      <header class="page-head"><h1>Test from my flashcard boxes</h1></header>
      <div class="card-form">
        <div class="form-grid"><div class="field"><label for="s-sub">Subject</label><select id="s-sub">${exOpts(exSubjectOpts(subjects), f.subjectId)}</select></div>
          <div class="field"><label for="s-ch">Chapter</label><select id="s-ch">${exOpts(chapters.map((c) => [c.id, (c.label ? c.label + ' · ' : '') + c.title]), f.chapterId, 'All chapters')}</select></div></div>
        <fieldset class="field"><legend class="label">Use cards from</legend>
          ${[1, 2, 3].map((b) => `<label class="check"><input type="checkbox" data-box="${b}" ${f.boxes.includes(b) ? 'checked' : ''}> Box ${b} (${counts[b]} cards)</label>`).join(' ')}</fieldset>
        <div class="form-grid"><div class="field"><label for="s-n">How many questions</label><input type="number" id="s-n" min="1" max="100" value="${f.count}" inputmode="numeric"></div>
          <div class="field"><label for="s-min">Time in minutes</label><input type="number" id="s-min" min="1" max="600" value="${f.minutes}" inputmode="numeric"></div></div>
        <p class="form-error" id="s-err" role="alert"></p>
        <div class="session-tools"><button type="button" class="btn" id="s-go">Start the test</button><a class="btn-quiet" href="#/exams" style="${exQuiet}">Cancel</a></div></div>`;
    const $ = (s) => el.querySelector(s), keep = () => { f.count = Number($('#s-n').value); f.minutes = Number($('#s-min').value); };
    $('#s-sub').addEventListener('change', (e) => { keep(); f.subjectId = e.target.value; f.chapterId = ''; draw(); });
    $('#s-ch').addEventListener('change', (e) => { keep(); f.chapterId = e.target.value; draw(); });
    el.querySelectorAll('[data-box]').forEach((c) => c.addEventListener('change', () => { keep(); f.boxes = [...el.querySelectorAll('[data-box]:checked')].map((x) => Number(x.dataset.box)); }));
    $('#s-go').addEventListener('click', async () => {
      keep(); const err = $('#s-err'); err.textContent = '';
      try {
        if (!f.subjectId) throw new Error('Choose a subject.');
        if (!f.boxes.length) throw new Error('Choose at least one box.');
        if (!Number.isInteger(f.count) || f.count < 1 || f.count > 100) throw new Error('Choose from 1 to 100 questions.');
        const cards = (await listCards({ subjectId: f.subjectId, chapterId: f.chapterId })).filter((c) => f.boxes.includes(c.box));
        if (!cards.length) throw new Error('There are no flashcards in those boxes. Pick other boxes or make cards first.');
        const n = Math.min(f.count, cards.length);
        const picked = f.boxes.length === 3 ? selectSession(cards, n) : examPick(cards, n);   // all three boxes: the exact Leitner session split
        const a = await startExam({ kind: 'cards', title: `Flashcard test · ${new Date().toLocaleDateString()}`, subjectId: f.subjectId, durationMin: f.minutes, items: picked.map(examCardItem) });
        location.hash = href('exams', 'run', a.id);
      } catch (ex) { err.textContent = ex.message; }
    });
  }
  await draw();
}

// ------------------------------------------------------------------ set up: Question Bank
async function exSetupBank(el) {
  const subjects = await allSubjects();
  const f = { subjectId: subjects[0]?.id || '', chapterId: '', sourceKind: '', type: '', count: 10, minutes: 20 };
  async function draw() {
    const chapters = f.subjectId ? await listChapters(f.subjectId) : [];
    const avail = f.subjectId ? await listQuestions({ subjectId: f.subjectId, chapterId: f.chapterId, sourceKind: f.sourceKind, type: f.type }) : [];
    el.innerHTML = `${erCrumbs('Test from my Question Bank')}
      <header class="page-head"><h1>Test from my Question Bank</h1><p>${avail.length} question${avail.length === 1 ? '' : 's'} match.${avail.some((q) => !q.marks) ? ` ${avail.filter((q) => !q.marks).length} have no marks saved and count as 1 mark each.` : ''}</p></header>
      <div class="card-form"><div class="form-grid">
        <div class="field"><label for="s-sub">Subject</label><select id="s-sub">${exOpts(exSubjectOpts(subjects), f.subjectId)}</select></div>
        <div class="field"><label for="s-ch">Chapter</label><select id="s-ch">${exOpts(chapters.map((c) => [c.id, (c.label ? c.label + ' · ' : '') + c.title]), f.chapterId, 'All chapters')}</select></div>
        <div class="field"><label for="s-src">Source</label><select id="s-src">${exOpts(Object.entries(Q_SOURCES), f.sourceKind, 'All sources')}</select></div>
        <div class="field"><label for="s-type">Type</label><select id="s-type">${exOpts(Object.entries(Q_TYPES), f.type, 'All types')}</select></div>
        <div class="field"><label for="s-n">How many questions</label><input type="number" id="s-n" min="1" max="100" value="${f.count}" inputmode="numeric"></div>
        <div class="field"><label for="s-min">Time in minutes</label><input type="number" id="s-min" min="1" max="600" value="${f.minutes}" inputmode="numeric"></div></div>
        <p class="form-error" id="s-err" role="alert"></p>
        <div class="session-tools"><button type="button" class="btn" id="s-go">Start the test</button><a class="btn-quiet" href="#/exams" style="${exQuiet}">Cancel</a></div></div>`;
    const $ = (s) => el.querySelector(s), keep = () => { f.count = Number($('#s-n').value); f.minutes = Number($('#s-min').value); };
    for (const [id, key] of [['#s-sub', 'subjectId'], ['#s-ch', 'chapterId'], ['#s-src', 'sourceKind'], ['#s-type', 'type']]) $(id).addEventListener('change', (e) => { keep(); f[key] = e.target.value; if (key === 'subjectId') f.chapterId = ''; draw(); });
    $('#s-go').addEventListener('click', async () => {
      keep(); const err = $('#s-err'); err.textContent = '';
      try {
        if (!avail.length) throw new Error('No questions match. Add questions to the Question Bank first.');
        if (!Number.isInteger(f.count) || f.count < 1 || f.count > 100) throw new Error('Choose from 1 to 100 questions.');
        const picked = examPick(avail, Math.min(f.count, avail.length));
        const a = await startExam({ kind: 'bank', title: `Question Bank test · ${new Date().toLocaleDateString()}`, subjectId: f.subjectId, durationMin: f.minutes, items: picked.map((q) => examQuestionItem(q)) });
        location.hash = href('exams', 'run', a.id);
      } catch (ex) { err.textContent = ex.message; }
    });
  }
  await draw();
}

// ------------------------------------------------------------------ papers
async function exPapers(el) {
  const [papers, qmap, subjects] = await Promise.all([listPapers(), questionMapAll(), allSubjects()]);
  const subName = new Map(subjects.map((s) => [s.id, `Class ${s.classLevel} · ${s.name}`]));
  const badge = (p) => { const v = paperVerification(p, qmap).state; return v === 'verified' ? `<span class="badge official">Verified</span> ${esc(p.paperSource)}` : v === 'stale' ? '<span class="badge warn">Questions changed since it was verified</span>' : '<span class="badge warn">Practice paper (not verified)</span>'; };
  const total = (p) => p.sections.flatMap((s) => s.questionIds).reduce((t, id) => t + (qmap.get(id)?.marks || 1), 0);
  el.innerHTML = `${erCrumbs('Papers')}<header class="page-head"><h1>Papers</h1><p>Papers you built from your Question Bank. The app never writes a paper for you.</p></header>
    <div class="session-tools"><a class="btn" href="#/exams/paper/new" style="${exLink}">Build a paper</a></div>
    ${papers.length ? `<ul class="list">${papers.map((p) => `<li class="row q-row"><div class="row-main plain"><span class="row-title">${esc(p.title)}</span>
        <span class="sub">${esc(subName.get(p.subjectId) || '')} · ${p.sections.flatMap((s) => s.questionIds).length} questions · ${total(p)} marks · ${p.durationMin} min</span><span class="sub">${badge(p)}</span></div>
        <div class="row-actions"><a class="btn-small" href="${href('exams', 'paper', p.id)}" style="${exLink}">Start</a><a class="btn-small" href="${href('exams', 'paper', 'edit', p.id)}" style="${exLink}">Edit</a><button type="button" class="btn-small" data-del="${esc(p.id)}">Delete</button></div></li>`).join('')}</ul>`
      : '<p class="empty">No papers yet.</p>'}`;
  el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => { if (!confirm('Delete this paper? Your past attempts at it are kept.')) return; await softDeletePaper(b.dataset.del); exPapers(el); }));
}

async function exPaperForm(el, id) {
  const stored = id ? await getPaper(id) : null;
  if (id && !stored) { el.innerHTML = `${erCrumbs('Not found')}<div class="card"><h2>Paper not found</h2></div>`; return; }
  const subjects = await allSubjects();
  const p = stored ? JSON.parse(JSON.stringify(stored)) : { title: '', subjectId: subjects[0]?.id || '', durationMin: 90, sections: [{ title: 'Section A', questionIds: [] }], paperSource: '', verified: false };
  let questions = [], chapterFilter = '';
  const checkedBox = { v: !!stored?.verified };
  async function loadQuestions() { questions = p.subjectId ? await listQuestions({ subjectId: p.subjectId }) : []; }
  function drawSections() {
    const used = new Map(); p.sections.forEach((s, i) => s.questionIds.forEach((q) => used.set(q, i)));
    el.querySelector('#pf-sections').innerHTML = p.sections.map((s, i) => `
      <fieldset class="card pf-sec" data-i="${i}"><div class="form-grid"><div class="field"><label for="pf-st-${i}">Section name</label><input type="text" id="pf-st-${i}" data-st="${i}" maxlength="80" value="${esc(s.title)}"></div></div>
        <p class="sub">${s.questionIds.length} question${s.questionIds.length === 1 ? '' : 's'} chosen</p>
        <details><summary>Choose questions</summary>${questions.length ? `<ul class="pf-qs">${questions.map((q) => `<li><label class="check"><input type="checkbox" data-q="${esc(q.id)}" data-sec="${i}" ${s.questionIds.includes(q.id) ? 'checked' : ''} ${used.has(q.id) && used.get(q.id) !== i ? 'disabled' : ''}> <span>${esc(q.text.slice(0, 110))}${q.text.length > 110 ? '…' : ''} <span class="badge">${esc(Q_SOURCES[q.sourceKind])}</span> ${q.marks ? `<span class="badge">${erMarks(q.marks)}</span>` : ''}${used.has(q.id) && used.get(q.id) !== i ? ' <span class="sub">(in another section)</span>' : ''}</span></label></li>`).join('')}</ul>` : '<p class="empty">This subject has no questions in the Question Bank yet.</p>'}</details>
        ${p.sections.length > 1 ? `<div class="session-tools"><button type="button" class="btn-quiet" data-rm="${i}">Remove this section</button></div>` : ''}</fieldset>`).join('');
  }
  await loadQuestions();
  el.innerHTML = `${erCrumbs(stored ? 'Edit paper' : 'Build a paper')}
    <form class="card-form" novalidate>
      <div class="form-grid"><div class="field"><label for="pf-title">Paper name</label><input type="text" id="pf-title" maxlength="120" value="${esc(p.title)}"></div>
        <div class="field"><label for="pf-sub">Subject</label><select id="pf-sub">${exOpts(exSubjectOpts(subjects), p.subjectId)}</select></div>
        <div class="field"><label for="pf-min">Time in minutes</label><input type="number" id="pf-min" min="1" max="600" value="${p.durationMin}" inputmode="numeric"></div></div>
      <div id="pf-sections"></div>
      <div class="session-tools"><button type="button" class="btn-quiet" id="pf-add">Add a section</button></div>
      <fieldset class="card"><legend class="label">Verified paper (optional)</legend>
        <p class="sub">A paper is “Verified” only when every question comes from NCERT or official CBSE material, you name the paper, and you checked it against the printed paper. Otherwise it is a practice paper.</p>
        <div class="field"><label for="pf-src">Which paper is it?</label><input type="text" id="pf-src" maxlength="200" value="${esc(p.paperSource)}" placeholder="For example: CBSE Class 11 Economics Sample Paper 2025-26"></div>
        <label class="check"><input type="checkbox" id="pf-ver" ${checkedBox.v ? 'checked' : ''}> I checked these questions against the printed paper</label></fieldset>
      <p class="form-error" id="pf-err" role="alert"></p>
      <div class="session-tools"><button class="btn" type="submit">Save paper</button><a class="btn-quiet" href="#/exams/papers" style="${exQuiet}">Cancel</a></div></form>`;
  const $ = (s) => el.querySelector(s);
  drawSections();
  $('#pf-title').addEventListener('input', (e) => { p.title = e.target.value; });
  $('#pf-min').addEventListener('input', (e) => { p.durationMin = e.target.value; });
  $('#pf-src').addEventListener('input', (e) => { p.paperSource = e.target.value; });
  $('#pf-sub').addEventListener('change', async (e) => { p.subjectId = e.target.value; p.sections.forEach((s) => { s.questionIds = []; }); await loadQuestions(); drawSections(); });
  $('#pf-add').addEventListener('click', () => { p.sections.push({ title: `Section ${String.fromCharCode(65 + p.sections.length)}`, questionIds: [] }); drawSections(); });
  $('#pf-sections').addEventListener('input', (e) => { const t = e.target.closest('[data-st]'); if (t) p.sections[Number(t.dataset.st)].title = t.value; });
  $('#pf-sections').addEventListener('change', (e) => {
    const c = e.target.closest('[data-q]'); if (!c) return; const s = p.sections[Number(c.dataset.sec)];
    s.questionIds = c.checked ? [...s.questionIds, c.dataset.q] : s.questionIds.filter((x) => x !== c.dataset.q);
    const open = [...el.querySelectorAll('.pf-sec details')].map((d) => d.open); drawSections(); el.querySelectorAll('.pf-sec details').forEach((d, i) => { d.open = !!open[i]; });
  });
  $('#pf-sections').addEventListener('click', (e) => { const r = e.target.closest('[data-rm]'); if (!r) return; p.sections.splice(Number(r.dataset.rm), 1); drawSections(); });
  $('form').addEventListener('submit', async (e) => {
    e.preventDefault(); const err = $('#pf-err'); err.textContent = '';
    const fields = { title: p.title, subjectId: p.subjectId, durationMin: p.durationMin, sections: p.sections, paperSource: p.paperSource, verify: $('#pf-ver').checked, checkedAgainstPrinted: $('#pf-ver').checked };
    try { if (stored) await updatePaper(stored.id, fields); else await createPaper(fields); location.hash = '#/exams/papers'; } catch (ex) { err.textContent = ex.message; }
  });
}

async function exPaperStart(el, id) {
  const p = await getPaper(id);
  if (!p) { el.innerHTML = `${erCrumbs('Not found')}<div class="card"><h2>Paper not found</h2></div>`; return; }
  const qmap = await questionMapAll(), v = paperVerification(p, qmap);
  const missing = p.sections.flatMap((s) => s.questionIds).some((q) => !qmap.has(q));
  const items = missing ? [] : p.sections.flatMap((s) => s.questionIds.map((q) => examQuestionItem(qmap.get(q), s.title)));
  const total = items.reduce((t, i) => t + i.marks, 0);
  el.innerHTML = `${erCrumbs(p.title)}<header class="page-head"><h1>${esc(p.title)}</h1></header>
    <section class="card"><p>${v.state === 'verified' ? `<span class="badge official">Verified paper</span> ${esc(p.paperSource)}` : v.state === 'stale' ? '<span class="badge warn">Questions changed since it was verified</span>' : '<span class="badge warn">Practice paper (not verified)</span>'}</p>
      <p>${items.length} questions · ${total} marks · ${p.durationMin} minutes</p>
      ${missing ? '<p class="form-error">A question in this paper was deleted. Edit the paper to remove it.</p>' : '<p class="sub">The clock starts when you press Start and keeps running if you leave the page.</p>'}
      <p class="form-error" id="ps-err" role="alert"></p>
      <div class="session-tools"><button type="button" class="btn" id="ps-go" ${missing ? 'disabled' : ''}>Start the paper</button><a class="btn-quiet" href="#/exams/papers" style="${exQuiet}">Back</a></div></section>`;
  el.querySelector('#ps-go').addEventListener('click', async () => {
    try { const a = await startExam({ kind: 'paper', title: p.title, subjectId: p.subjectId, durationMin: p.durationMin, items, paper: p, verification: v }); location.hash = href('exams', 'run', a.id); }
    catch (ex) { el.querySelector('#ps-err').textContent = ex.message; }
  });
}

// ------------------------------------------------------------------ history and comparison
async function exHistory(el) {
  const all = await listExamAttempts();
  el.innerHTML = `${erCrumbs('History')}<header class="page-head"><h1>Attempt history</h1><p>${all.length} attempt${all.length === 1 ? '' : 's'}. Every attempt is kept.</p></header>
    ${all.length ? `<ul class="list">${all.map((x) => { const r = x.status === 'done' ? examResult(x) : null; return `<li class="row">
      ${x.status === 'done' ? `<label class="check" style="padding:0 .6rem"><input type="checkbox" data-cmp="${esc(x.id)}" aria-label="Select to compare"></label>` : ''}
      <a class="row-main" href="${href('exams', x.status === 'done' ? 'result' : x.status === 'running' ? 'run' : 'mark', x.id)}"><span class="row-title">${esc(x.title)}</span>
        <span class="sub">${esc(erWhen(x.startedAt))} · ${r ? `${r.score} / ${r.total} (${r.pct}%)` : exStatusText[x.status]}${x.verification?.state === 'verified' ? ' · Verified paper' : ''}</span></a></li>`; }).join('')}</ul>
      <p class="sub" id="cmp-help">Tick two finished attempts to compare them.</p><p class="form-error" id="cmp-err" role="alert"></p>
      <div class="session-tools"><button type="button" class="btn" id="cmp-go" disabled>Compare the two</button></div>` : '<p class="empty">No attempts yet. Start a test from Examination Mode.</p>'}`;
  const go = el.querySelector('#cmp-go'); if (!go) return;
  const picked = () => [...el.querySelectorAll('[data-cmp]:checked')].map((c) => c.dataset.cmp);
  el.addEventListener('change', (e) => { if (!e.target.closest('[data-cmp]')) return; const p = picked(); if (p.length > 2) e.target.checked = false; go.disabled = picked().length !== 2; });
  go.addEventListener('click', () => { const [a, b] = picked(); const x = all.find((i) => i.id === a), y = all.find((i) => i.id === b); const [older, newer] = x.startedAt <= y.startedAt ? [x, y] : [y, x]; location.hash = href('exams', 'compare', older.id, newer.id); });
}

async function exCompare(el, idA, idB) {
  const [a, b] = await Promise.all([getExamAttempt(idA), getExamAttempt(idB)]);
  if (!a || !b || a.status !== 'done' || b.status !== 'done') { el.innerHTML = `${erCrumbs('Compare')}<div class="card"><h2>These attempts cannot be compared</h2><p class="empty">Both must be finished and marked. <a href="#/exams/history">Back to history</a></p></div>`; return; }
  const c = examCompare(a, b), names = new Map([...(await erChapterNames(a.subjectId)), ...(await erChapterNames(b.subjectId))]);
  const arrow = { better: '▲ better', worse: '▼ lower', same: '= same' };
  el.innerHTML = `${erCrumbs('Compare')}<header class="page-head"><h1>Compare two attempts</h1></header>
    ${c.sameTest ? '' : '<p class="notice">These are different tests, so compare chapter by chapter. The totals may not be fair to compare.</p>'}
    <div class="table-wrap"><table class="ex-table"><thead><tr><th></th><th>Earlier</th><th>Later</th></tr></thead><tbody>
      <tr><td>Test</td><td>${esc(a.title)}<br><span class="sub">${esc(erWhen(a.startedAt))}</span></td><td>${esc(b.title)}<br><span class="sub">${esc(erWhen(b.startedAt))}</span></td></tr>
      <tr><td>Marks</td><td>${c.A.score} / ${c.A.total} (${c.A.pct}%)</td><td>${c.B.score} / ${c.B.total} (${c.B.pct}%) <strong>${c.diffPct > 0 ? '+' : ''}${c.diffPct} points</strong></td></tr>
      <tr><td>Time used</td><td>${c.A.timeUsedSec !== null ? examClock(c.A.timeUsedSec) : '—'}</td><td>${c.B.timeUsedSec !== null ? examClock(c.B.timeUsedSec) : '—'}</td></tr>
      <tr><td>Marked</td><td>${c.A.official} official, ${c.A.self} self</td><td>${c.B.official} official, ${c.B.self} self</td></tr></tbody></table></div>
    <h2 class="part-head">Chapters in both attempts</h2>
    ${c.chapters.length ? `<div class="table-wrap"><table class="ex-table"><thead><tr><th>Chapter</th><th>Earlier</th><th>Later</th><th>Change</th></tr></thead><tbody>${c.chapters.map((x) => `<tr><td>${esc(names.get(x.chapterId) || 'No chapter')}</td><td>${x.pctA}%</td><td>${x.pctB}%</td><td>${arrow[x.verdict]}${x.verdict === 'same' ? '' : ` (${x.diff > 0 ? '+' : ''}${x.diff})`}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">The two attempts have no chapter in common.</p>'}
    <div class="session-tools"><a class="btn-quiet" href="#/exams/history" style="${exQuiet}">Back to history</a></div>`;
}
