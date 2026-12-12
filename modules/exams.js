// Examination Mode: card tests from the three boxes, Question Bank tests, papers, timed attempts, the student's own marking, results, comparison.
import { listChapters } from '../data/curriculum-store.js';
import { listCards } from '../data/flashcards.js';
import { listQuestions, Q_TYPES, Q_SOURCES } from '../data/questions.js';
import { getSetting } from '../data/settings.js';
import { getFeedback } from '../ai/answer-ai.js';
import { prepareImage } from '../data/flashcards.js';
import {
  buildCardItems, createExam, getExam, listExams, startAttempt, getExamAttempt, saveAttemptState, listExamAttempts, remainingMs, submitAttempt,
  setMark, computeResult, finishMarking, compareAttempts, basisLabel, maxMarks, questionItem, paperStatus,
} from '../data/exams.js';
import { allSubjects } from './card-form.js';
import { renderRich } from '../shell/math.js';
import { esc, href } from '../shell/util.js';

const opts = (items, sel, blank) => (blank ? `<option value="">${esc(blank)}</option>` : '') + items.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(sel) ? 'selected' : ''}>${esc(l)}</option>`).join('');
const chTitle = (c) => (c.label ? c.label + ' · ' : '') + c.title;
const crumbs = (label) => `<nav class="crumbs" aria-label="Breadcrumb"><a href="#/exams">Examination Mode</a><span>›</span><span>${esc(label)}</span></nav>`;
const when = (t) => new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
const mmss = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(x).padStart(2, '0'); };
const debounce = (fn, ms = 400) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const linkBtn = 'text-decoration:none;display:inline-flex;align-items:center';

async function chapterNames() {
  const map = new Map();
  for (const s of await allSubjects()) for (const c of await listChapters(s.id)) map.set(c.id, chTitle(c));
  return map;
}

let stopTimer = null;
export async function renderExams(el, section, params = []) {
  if (stopTimer) { stopTimer(); stopTimer = null; }
  const [page, id] = params;
  if (page === 'cards') return setupCards(el);
  if (page === 'qbank') return setupBank(el);
  if (page === 'paper') return setupPaper(el);
  if (page === 'take') return take(el, id);
  if (page === 'mark') return mark(el, id);
  if (page === 'result') return result(el, id);
  return home(el);
}

// ------------------------------------------------------------------ home
async function home(el) {
  const [exams, attempts] = await Promise.all([listExams(), listExamAttempts()]);
  const aLink = (a) => a.status === 'running' ? href('exams', 'take', a.id) : a.status === 'submitted' ? href('exams', 'mark', a.id) : href('exams', 'result', a.id);
  const aText = (a) => a.status === 'running' ? 'Continue' : a.status === 'submitted' ? 'Mark it' : 'See result';
  el.innerHTML = `<header class="page-head"><h1>Examination Mode</h1><p>Timed tests from your own cards and questions. You mark your own answers.</p></header>
    <div class="dash-grid">
      <section class="card"><h2>Card test</h2><p class="sub">From your three boxes. Cards you get wrong move by the usual Leitner rules.</p><p><a class="btn" style="${linkBtn}" href="#/exams/cards">Set up a card test</a></p></section>
      <section class="card"><h2>Question Bank test</h2><p class="sub">Pick or filter your own questions, each with its source.</p><p><a class="btn" style="${linkBtn}" href="#/exams/qbank">Set up a test</a></p></section>
      <section class="card"><h2>Paper</h2><p class="sub">Sections, marks and total time. Verified only if you check it against the printed paper.</p><p><a class="btn" style="${linkBtn}" href="#/exams/paper">Build a paper</a></p></section>
    </div>
    <h2 class="part-head">Saved tests and papers</h2>
    <div id="ex-list">${exams.length ? exams.map((e) => `<div class="card row-card"><div><strong>${esc(e.title)}</strong> ${e.isPaper ? (e.verification?.verified ? '<span class="badge official">Verified</span>' : '<span class="badge warn">Practice paper (not verified)</span>') : `<span class="badge">${e.kind === 'cards' ? 'Card test' : 'Question Bank test'}</span>`}
        <p class="sub">${e.items.length} question${e.items.length === 1 ? '' : 's'} · ${e.durationMin} minutes${e.verification?.verified ? ' · checked against: ' + esc(e.verification.name) : ''}</p></div>
        <button type="button" class="btn-small" data-start="${esc(e.id)}">Start again</button></div>`).join('') : '<p class="empty">Nothing saved yet. Set up a test above.</p>'}</div>
    <h2 class="part-head">Attempt history</h2>
    <div>${attempts.length ? attempts.map((a) => `<div class="card row-card"><div><strong>${esc(a.title)}</strong> <span class="badge">${a.status === 'marked' ? 'Marked' : a.status === 'submitted' ? 'Waiting to be marked' : 'Running'}</span>
        <p class="sub">${when(a.startedAt)}${a.result ? ` · ${a.result.got}/${a.result.total} (${a.result.pct}%)` : ''}</p></div>
        <a class="btn-small" style="${linkBtn}" href="${aLink(a)}">${aText(a)}</a></div>`).join('') : '<p class="empty">No attempts yet.</p>'}</div>`;
  el.querySelectorAll('[data-start]').forEach((b) => b.addEventListener('click', async () => {
    const e = await getExam(b.dataset.start); if (!e) return;
    const a = await startAttempt(e); location.hash = href('exams', 'take', a.id);
  }));
}

// ------------------------------------------------------------------ card test setup
async function setupCards(el) {
  const subjects = await allSubjects();
  const st = { subjectId: subjects[0]?.id || '', chapterIds: new Set(), boxes: new Set([1, 2, 3]), count: 10, minutes: 15 };
  el.innerHTML = `${crumbs('Card test')}<div class="card-form">
    <p class="sub">The test is built from your flashcards. Nothing is invented.</p>
    <div class="field"><label for="c-sub">Subject</label><select id="c-sub">${opts(subjects.map((s) => [s.id, `Class ${s.classLevel} · ${s.name}`]), st.subjectId, 'Choose a subject')}</select></div>
    <div class="field"><span class="label">Chapters (none ticked means all chapters)</span><div id="c-ch"></div></div>
    <div class="field"><span class="label">Draw cards from</span><div class="seg-checks" id="c-box">${[1, 2, 3].map((b) => `<label class="check"><input type="checkbox" value="${b}" checked> Box ${b}</label>`).join('')}</div></div>
    <div class="form-grid"><div class="field"><label for="c-n">How many questions</label><input type="number" id="c-n" min="1" max="200" value="10"></div>
    <div class="field"><label for="c-m">Time (minutes)</label><input type="number" id="c-m" min="1" max="600" value="15"></div></div>
    <p class="sub" id="c-avail" role="status"></p><p class="form-error" id="c-err" role="alert"></p>
    <div class="session-tools"><button type="button" class="btn" id="c-go">Start the test</button></div></div>`;
  const q = (s) => el.querySelector(s);
  async function drawChapters() {
    const chs = st.subjectId ? await listChapters(st.subjectId) : [];
    q('#c-ch').innerHTML = chs.map((c) => `<label class="check"><input type="checkbox" value="${esc(c.id)}"> ${esc(chTitle(c))}</label>`).join('') || '<p class="sub">Choose a subject first.</p>';
    st.chapterIds.clear(); await avail();
  }
  async function avail() {
    const r = await buildCardItems({ subjectId: st.subjectId, chapterIds: [...st.chapterIds], boxes: [...st.boxes], count: 1e6 });
    q('#c-avail').textContent = st.subjectId ? `${r.available} card${r.available === 1 ? '' : 's'} match.` : '';
    return r.available;
  }
  q('#c-sub').addEventListener('change', (e) => { st.subjectId = e.target.value; drawChapters(); });
  q('#c-ch').addEventListener('change', (e) => { e.target.checked ? st.chapterIds.add(e.target.value) : st.chapterIds.delete(e.target.value); avail(); });
  q('#c-box').addEventListener('change', (e) => { e.target.checked ? st.boxes.add(Number(e.target.value)) : st.boxes.delete(Number(e.target.value)); avail(); });
  await drawChapters();
  q('#c-go').addEventListener('click', async () => {
    const err = (m) => { q('#c-err').textContent = m; };
    err('');
    if (!st.subjectId) return err('Choose a subject.');
    if (!st.boxes.size) return err('Choose at least one box.');
    try {
      const r = await buildCardItems({ subjectId: st.subjectId, chapterIds: [...st.chapterIds], boxes: [...st.boxes], count: Number(q('#c-n').value) || 10 });
      if (!r.items.length) return err('No cards match. Add cards, or change the chapters and boxes.');
      const subj = subjects.find((s) => s.id === st.subjectId);
      const exam = await createExam({ kind: 'cards', title: `${subj?.name || 'Card'} card test`, subjectId: st.subjectId, durationMin: q('#c-m').value, items: r.items });
      const a = await startAttempt(exam); location.hash = href('exams', 'take', a.id);
    } catch (e) { err(e.message); }
  });
}

// ------------------------------------------------------------------ question picker (shared by the test and the paper)
function filterBar(subjects) {
  return `<div class="form-grid"><div class="field"><label for="f-sub">Subject</label><select id="f-sub">${opts(subjects.map((s) => [s.id, `Class ${s.classLevel} · ${s.name}`]), '', 'Any subject')}</select></div>
    <div class="field"><label for="f-ch">Chapter</label><select id="f-ch" disabled><option value="">Any chapter</option></select></div>
    <div class="field"><label for="f-src">Source</label><select id="f-src">${opts(Object.entries(Q_SOURCES), '', 'Any source')}</select></div>
    <div class="field"><label for="f-type">Type</label><select id="f-type">${opts(Object.entries(Q_TYPES), '', 'Any type')}</select></div></div>`;
}
async function wireFilters(el, f, onChange) {
  const q = (s) => el.querySelector(s);
  q('#f-sub').addEventListener('change', async (e) => {
    f.subjectId = e.target.value; f.chapterId = '';
    const chs = f.subjectId ? await listChapters(f.subjectId) : [];
    q('#f-ch').innerHTML = opts(chs.map((c) => [c.id, chTitle(c)]), '', 'Any chapter'); q('#f-ch').disabled = !f.subjectId; onChange();
  });
  q('#f-ch').addEventListener('change', (e) => { f.chapterId = e.target.value; onChange(); });
  q('#f-src').addEventListener('change', (e) => { f.sourceKind = e.target.value; onChange(); });
  q('#f-type').addEventListener('change', (e) => { f.type = e.target.value; onChange(); });
}

// ------------------------------------------------------------------ Question Bank test setup
async function setupBank(el) {
  const subjects = await allSubjects(); const names = await chapterNames();
  const f = { subjectId: '', chapterId: '', sourceKind: '', type: '' }; const picked = new Set(); let shown = [];
  el.innerHTML = `${crumbs('Question Bank test')}<div class="card-form">
    <p class="sub">Choose questions from your Question Bank. Filter first, then tick the ones you want.</p>${filterBar(subjects)}
    <div class="session-tools"><button type="button" class="btn-small" id="b-all">Tick all shown</button><button type="button" class="btn-small" id="b-none">Untick all</button><span class="sub" id="b-count" role="status"></span></div>
    <div id="b-list"></div>
    <div class="form-grid"><div class="field"><label for="b-title">Name of the test</label><input type="text" id="b-title" maxlength="200" value="Question Bank test"></div>
    <div class="field"><label for="b-m">Time (minutes)</label><input type="number" id="b-m" min="1" max="600" value="30"></div></div>
    <p class="form-error" id="b-err" role="alert"></p><div class="session-tools"><button type="button" class="btn" id="b-go">Start the test</button></div></div>`;
  const q = (s) => el.querySelector(s);
  async function draw() {
    shown = await listQuestions(f);
    q('#b-list').innerHTML = shown.length ? shown.map((x) => `<label class="check pick-row"><input type="checkbox" value="${esc(x.id)}" ${picked.has(x.id) ? 'checked' : ''}> <span>${esc(x.text.slice(0, 140))}${x.text.length > 140 ? '…' : ''} <span class="sub">(${esc(Q_TYPES[x.type])}${x.marks ? ', ' + x.marks + ' marks' : ''} · ${esc(Q_SOURCES[x.sourceKind])}: ${esc(x.sourceNote)} · ${esc(names.get(x.chapterId) || '')})</span></span></label>`).join('') : '<p class="empty">No questions match. Add some in the Question Bank.</p>';
    count();
  }
  const count = () => { q('#b-count').textContent = `${picked.size} chosen`; };
  q('#b-list').addEventListener('change', (e) => { e.target.checked ? picked.add(e.target.value) : picked.delete(e.target.value); count(); });
  q('#b-all').addEventListener('click', () => { shown.forEach((x) => picked.add(x.id)); draw(); });
  q('#b-none').addEventListener('click', () => { picked.clear(); draw(); });
  await wireFilters(el, f, draw); await draw();
  q('#b-go').addEventListener('click', async () => {
    const err = (m) => { q('#b-err').textContent = m; }; err('');
    try {
      const all = await listQuestions({}); const items = all.filter((x) => picked.has(x.id)).map((x) => questionItem(x));
      const exam = await createExam({ kind: 'qbank', title: q('#b-title').value, durationMin: q('#b-m').value, items });
      const a = await startAttempt(exam); location.hash = href('exams', 'take', a.id);
    } catch (e) { err(e.message); }
  });
}

// ------------------------------------------------------------------ paper builder
async function setupPaper(el) {
  const subjects = await allSubjects(); const names = await chapterNames();
  const st = { subjectId: subjects[0]?.id || '', sections: ['Section A', 'Section B', 'Section C'], assign: {} };
  let list = [];
  el.innerHTML = `${crumbs('Build a paper')}<div class="card-form">
    <p class="sub">You build the paper from questions in your own Question Bank. The app never writes or invents a paper.</p>
    <div class="form-grid"><div class="field"><label for="p-title">Name of the paper</label><input type="text" id="p-title" maxlength="200" value="My practice paper"></div>
    <div class="field"><label for="p-sub">Subject</label><select id="p-sub">${opts(subjects.map((s) => [s.id, `Class ${s.classLevel} · ${s.name}`]), st.subjectId, 'Choose a subject')}</select></div>
    <div class="field"><label for="p-m">Total time (minutes)</label><input type="number" id="p-m" min="1" max="600" value="90"></div></div>
    <div class="field"><span class="label">Section names</span><div class="form-grid">${st.sections.map((s, i) => `<input type="text" data-sec="${i}" value="${esc(s)}" maxlength="60" aria-label="Section ${i + 1} name">`).join('')}</div></div>
    <div class="field"><span class="label">Questions: choose a section for each one you want in the paper</span><div id="p-list"></div></div>
    <p class="notice" id="p-sum" role="status"></p>
    <div class="field"><span class="label">Verification</span>
      <label class="check"><input type="checkbox" id="p-chk"> I checked this against the printed paper</label>
      <label for="p-vname">Name the paper you checked it against</label><input type="text" id="p-vname" maxlength="200" placeholder="For example: CBSE Class 12 Economics 2024, Set 1"></div>
    <p class="form-error" id="p-err" role="alert"></p><div class="session-tools"><button type="button" class="btn" id="p-go">Save the paper and start</button></div></div>`;
  const q = (s) => el.querySelector(s);
  const secOpts = (sel) => `<option value="">Not in the paper</option>` + st.sections.map((s, i) => `<option value="${i}" ${String(sel) === String(i) ? 'selected' : ''}>${esc(s || 'Section ' + (i + 1))}</option>`).join('');
  async function drawList() {
    list = st.subjectId ? await listQuestions({ subjectId: st.subjectId }) : [];
    q('#p-list').innerHTML = list.length ? list.map((x) => `<div class="pick-row"><select data-q="${esc(x.id)}" aria-label="Section for this question">${secOpts(st.assign[x.id] ?? '')}</select>
      <span>${esc(x.text.slice(0, 140))}${x.text.length > 140 ? '…' : ''} <span class="sub">(${x.marks ? x.marks + ' marks' : 'marks not saved, counted as 1'} · ${esc(Q_SOURCES[x.sourceKind])}: ${esc(x.sourceNote)} · ${esc(names.get(x.chapterId) || '')})</span></span></div>`).join('') : '<p class="empty">No questions for this subject. Add some in the Question Bank.</p>';
    sum();
  }
  const chosen = () => {
    const out = [];
    st.sections.forEach((name, si) => list.filter((x) => String(st.assign[x.id]) === String(si)).forEach((x) => out.push(questionItem(x, name || 'Section ' + (si + 1)))));
    return out;
  };
  function sum() {
    const items = chosen(), total = items.reduce((t, i) => t + maxMarks(i), 0);
    const s = paperStatus(items, q('#p-chk').checked, q('#p-vname').value);
    q('#p-sum').innerHTML = `${items.length} question${items.length === 1 ? '' : 's'} · ${total} marks · ${s.verified ? '<strong>Verified</strong>' : '<strong>Practice paper (not verified)</strong>' + (s.why ? ': ' + esc(s.why) : '')}`;
  }
  q('#p-sub').addEventListener('change', (e) => { st.subjectId = e.target.value; st.assign = {}; drawList(); });
  q('#p-list').addEventListener('change', (e) => { const id = e.target.dataset.q; if (id) { st.assign[id] = e.target.value; sum(); } });
  el.querySelectorAll('[data-sec]').forEach((i) => i.addEventListener('input', () => { st.sections[Number(i.dataset.sec)] = i.value; sum(); }));
  el.querySelectorAll('[data-sec]').forEach((i) => i.addEventListener('change', drawList));
  q('#p-chk').addEventListener('change', sum); q('#p-vname').addEventListener('input', sum);
  await drawList();
  q('#p-go').addEventListener('click', async () => {
    const err = (m) => { q('#p-err').textContent = m; }; err('');
    try {
      if (!st.subjectId) throw new Error('Choose a subject.');
      const items = chosen(), s = paperStatus(items, q('#p-chk').checked, q('#p-vname').value);
      const exam = await createExam({ kind: 'qbank', title: q('#p-title').value, subjectId: st.subjectId, durationMin: q('#p-m').value, items, isPaper: true, verification: { verified: s.verified, name: s.name, checkedByStudent: q('#p-chk').checked }, sections: st.sections.filter(Boolean) });
      const a = await startAttempt(exam); location.hash = href('exams', 'take', a.id);
    } catch (e) { err(e.message); }
  });
}

// ------------------------------------------------------------------ taking the test
async function take(el, id) {
  const a = await getExamAttempt(id);
  if (!a) { el.innerHTML = `${crumbs('Not found')}<div class="card"><h2>Attempt not found</h2></div>`; return; }
  if (a.status === 'submitted') { location.hash = href('exams', 'mark', a.id); return; }
  if (a.status === 'marked') { location.hash = href('exams', 'result', a.id); return; }
  let idx = Math.min(a.current || 0, a.items.length - 1), done = false;
  const ans = (i) => (a.answers[i.id] ||= { via: 'typed', text: '', image: '' });
  const save = debounce(() => { if (!done) saveAttemptState(a); }); // never write a stale copy after the test was submitted
  async function finish(auto) {
    if (done) return; done = true; clearInterval(timer);
    await submitAttempt(a); location.hash = href('exams', 'mark', a.id);
  }
  el.innerHTML = `${crumbs(a.title)}<div class="ex-bar"><strong id="ex-time" role="timer" aria-live="off"></strong><span class="sub" id="ex-warn" role="status" aria-live="polite"></span>
    <button type="button" class="btn" id="ex-submit">Submit the test</button></div>
    <div class="ex-nav" id="ex-nav" aria-label="Questions"></div><div id="ex-q"></div>`;
  const $ = (s) => el.querySelector(s);
  const tick = () => {
    const r = remainingMs(a); $('#ex-time').textContent = 'Time left ' + mmss(r / 1000);
    if (r <= 5 * 60000 && r > 0) $('#ex-warn').textContent = r <= 60000 ? 'Less than a minute left.' : 'Under 5 minutes left.';
    if (r <= 0) { $('#ex-warn').textContent = 'Time is up. Submitting…'; finish(true); }
  };
  const timer = setInterval(tick, 1000); stopTimer = () => clearInterval(timer);
  window.addEventListener('hashchange', () => { clearInterval(timer); if (!done) saveAttemptState(a); }, { once: true });
  tick();
  function drawNav() {
    $('#ex-nav').innerHTML = a.items.map((i, n) => {
      const r = a.answers[i.id], has = r && (r.text?.trim() || r.image || r.via === 'paper');
      return `<button type="button" class="ex-n ${n === idx ? 'cur' : ''} ${has ? 'ans' : ''} ${a.flags[i.id] ? 'flag' : ''}" data-n="${n}" aria-label="Question ${n + 1}${a.flags[i.id] ? ', flagged' : ''}${has ? ', answered' : ''}" ${n === idx ? 'aria-current="true"' : ''}>${n + 1}${a.flags[i.id] ? '⚑' : ''}</button>`;
    }).join('');
  }
  function draw() {
    const i = a.items[idx], r = ans(i); a.current = idx; if (!done) saveAttemptState(a);
    $('#ex-q').innerHTML = `<div class="card ex-card"><p class="sub">Question ${idx + 1} of ${a.items.length}${i.section ? ' · ' + esc(i.section) : ''} · ${maxMarks(i)} mark${maxMarks(i) === 1 ? '' : 's'}${i.sourceNote ? ' · ' + esc(i.sourceNote) : ''}</p>
      <div class="ex-text">${renderRich(i.text)}</div>
      <div class="field"><span class="label">How will you answer?</span><div class="seg" role="radiogroup" aria-label="Answer method">
        ${[['typed', 'Type it here'], ['photo', 'Upload a photo'], ['paper', 'I will write on paper']].map(([v, l]) => `<label><input type="radio" name="via" value="${v}" ${r.via === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></div>
      <div id="ex-ans"></div>
      <div class="session-tools"><button type="button" class="btn-small" id="ex-flag" aria-pressed="${!!a.flags[i.id]}">${a.flags[i.id] ? '⚑ Flagged' : 'Flag this question'}</button></div>
      <div class="session-tools"><button type="button" class="btn-quiet" id="ex-prev" ${idx === 0 ? 'disabled' : ''}>Previous</button><button type="button" class="btn-quiet" id="ex-next" ${idx === a.items.length - 1 ? 'disabled' : ''}>Next</button></div></div>`;
    drawAns(); drawNav();
    el.querySelectorAll('input[name=via]').forEach((x) => x.addEventListener('change', () => { r.via = x.value; saveAttemptState(a); drawAns(); drawNav(); }));
    $('#ex-flag').addEventListener('click', () => { a.flags[i.id] = !a.flags[i.id]; if (!a.flags[i.id]) delete a.flags[i.id]; saveAttemptState(a); draw(); });
    $('#ex-prev').addEventListener('click', () => { idx--; draw(); });
    $('#ex-next').addEventListener('click', () => { idx++; draw(); });
  }
  function drawAns() {
    const i = a.items[idx], r = ans(i), box = $('#ex-ans');
    if (r.via === 'typed') {
      box.innerHTML = `<div class="field"><label for="ex-text">Your answer</label><textarea id="ex-text" rows="9" maxlength="6000"></textarea></div>`;
      const t = box.querySelector('textarea'); t.value = r.text || '';
      t.addEventListener('input', () => { r.text = t.value; save(); drawNavSoft(); });
    } else if (r.via === 'photo') {
      box.innerHTML = `<div class="field"><label>Choose a photo of your answer<input type="file" accept="image/*" id="ex-file"></label></div>${r.image ? `<img class="ex-img" src="${r.image}" alt="Your uploaded answer">` : ''}<p class="form-error" id="ex-err" role="alert"></p>`;
      box.querySelector('#ex-file').addEventListener('change', async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try { r.image = await prepareImage(f); await saveAttemptState(a); drawAns(); drawNav(); } catch (x) { box.querySelector('#ex-err').textContent = x.message; }
      });
    } else box.innerHTML = '<p class="notice">Write your answer on paper. When you submit, you will check it against the answer and enter your marks.</p>';
  }
  const drawNavSoft = debounce(drawNav, 300);
  $('#ex-nav').addEventListener('click', (e) => { const b = e.target.closest('[data-n]'); if (b) { idx = Number(b.dataset.n); draw(); } });
  $('#ex-submit').addEventListener('click', () => {
    const un = a.items.filter((i) => { const r = a.answers[i.id]; return !(r && (r.text?.trim() || r.image || r.via === 'paper')); }).length;
    if (confirm(un ? `${un} question${un === 1 ? ' is' : 's are'} not answered. Submit anyway?` : 'Submit the test now?')) finish(false);
  });
  draw();
}

// ------------------------------------------------------------------ marking
async function mark(el, id) {
  const a = await getExamAttempt(id);
  if (!a) { el.innerHTML = `${crumbs('Not found')}<div class="card"><h2>Attempt not found</h2></div>`; return; }
  if (a.status === 'marked') { location.hash = href('exams', 'result', a.id); return; }
  if (a.status === 'running') { location.hash = href('exams', 'take', a.id); return; }
  const names = await chapterNames(); const subjects = await allSubjects();
  const save = () => saveAttemptState(a);
  const answerHtml = (i) => { const r = a.answers[i.id]; return !r ? '<p class="sub">No answer was entered.</p>' : r.via === 'paper' ? '<p class="sub">Answered on paper.</p>' : r.via === 'photo' ? (r.image ? `<img class="ex-img" src="${r.image}" alt="Your uploaded answer">` : '<p class="sub">No photo was uploaded.</p>') : r.text?.trim() ? `<div class="ex-text">${esc(r.text).replace(/\n/g, '<br>')}</div>` : '<p class="sub">No answer was typed.</p>'; };
  el.innerHTML = `${crumbs('Mark ' + a.title)}<header class="page-head"><h1>Mark your answers</h1><p>Time taken: ${mmss((a.submittedAt - a.startedAt) / 1000)}. You are the examiner. Be honest: the marks are only as good as your checking.</p></header>
    ${a.items.map((i, n) => {
      const max = maxMarks(i), m = a.marks[i.id];
      return `<section class="card" data-i="${esc(i.id)}"><p class="sub">Question ${n + 1}${i.section ? ' · ' + esc(i.section) : ''} · ${esc(names.get(i.chapterId) || '')} · ${max} mark${max === 1 ? '' : 's'}${i.marks ? '' : ' (no marks saved, counted as 1)'}${i.sourceNote ? ' · ' + esc(i.sourceNote) : ''}</p>
        <div class="ex-text">${renderRich(i.text)}</div>
        <h3>Your answer</h3>${answerHtml(i)}
        <h3>${i.kind === 'card' ? 'The answer on your flashcard' : 'Answer or scheme saved from the source'}</h3>
        ${i.kind === 'card' ? `<div class="ex-text official-box">${renderRich(i.cardAnswer)}</div>` : i.official ? `<div class="ex-text official-box">${renderRich(i.official)}</div>` : '<p class="notice">No scheme was saved for this question. Give your own mark. It will be labelled self-marked.</p>'}
        <div class="field"><span class="label">${i.kind === 'card' ? 'Did you get it right?' : 'Go through it mark by mark'}</span>
          ${max <= 10 ? `<div class="ticks">${Array.from({ length: max }, (_, k) => `<label class="check"><input type="checkbox" data-tick="${k}" ${m && m.awarded > k ? 'checked' : ''}> ${i.kind === 'card' ? 'Yes, I had it right' : 'Mark ' + (k + 1)}</label>`).join('')}</div>` : ''}
          <label for="sel-${esc(i.id)}">Marks you give (out of ${max})</label>
          <select id="sel-${esc(i.id)}" data-sel><option value="">Not marked yet</option>${Array.from({ length: max * 2 + 1 }, (_, k) => k / 2).map((v) => `<option value="${v}" ${m && m.awarded === v ? 'selected' : ''}>${v}</option>`).join('')}</select>
          <span class="badge ${i.official ? 'official' : ''}" data-basis>${i.official ? 'Marked against a saved scheme' : 'Self-marked'}</span></div>
        ${i.kind === 'question' && a.answers[i.id]?.via === 'typed' && a.answers[i.id].text?.trim() ? `<div class="session-tools"><button type="button" class="btn-small" data-ai>Ask the AI for an indicative mark (optional)</button></div><p class="sub" data-ai-out role="status"></p>` : ''}
      </section>`;
    }).join('')}
    <p class="form-error" id="mk-err" role="alert"></p>
    <div class="session-tools"><button type="button" class="btn" id="mk-done">Finish marking and see the result</button></div>`;
  const setAwarded = (card, v) => {
    const i = a.items.find((x) => x.id === card.dataset.i), max = maxMarks(i);
    if (v === '' || v === null) { delete a.marks[i.id]; } else setMark(a, i.id, v);
    const n = a.marks[i.id]?.awarded ?? 0;
    card.querySelectorAll('[data-tick]').forEach((t) => { t.checked = Number(t.dataset.tick) < n; });
    card.querySelector('[data-sel]').value = a.marks[i.id] ? String(a.marks[i.id].awarded) : ''; save();
  };
  el.addEventListener('change', (e) => {
    const card = e.target.closest('[data-i]'); if (!card) return;
    if (e.target.matches('[data-tick]')) setAwarded(card, [...card.querySelectorAll('[data-tick]')].filter((t) => t.checked).length);
    else if (e.target.matches('[data-sel]')) setAwarded(card, e.target.value);
  });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-ai]'); if (!b) return;
    const card = b.closest('[data-i]'), i = a.items.find((x) => x.id === card.dataset.i), out = card.querySelector('[data-ai-out]');
    b.disabled = true; out.textContent = 'Asking the free AI…';
    try {
      const subj = subjects.find((s) => s.id === i.subjectId);
      const r = await getFeedback({ question: i.text, officialAnswer: i.official, answer: a.answers[i.id].text, marks: i.marks, classLevel: subj?.classLevel, subjectName: subj?.name, preference: getSetting('aiProvider') || 'auto' });
      out.textContent = `Indicative only, not official marking and not counted in your score${r.mark !== null ? `: about ${r.mark} out of ${i.marks}` : ''}. ${r.comment || ''}`;
    } catch (x) { out.textContent = `The AI could not help: ${x.message}`; }
    b.disabled = false;
  });
  el.querySelector('#mk-done').addEventListener('click', async () => {
    const un = a.items.filter((i) => !a.marks[i.id]).length;
    if (un && !confirm(`${un} question${un === 1 ? ' is' : 's are'} not marked and will count as 0. Finish anyway?`)) return;
    try { await finishMarking(a); location.hash = href('exams', 'result', a.id); } catch (x) { el.querySelector('#mk-err').textContent = x.message; }
  });
}

// ------------------------------------------------------------------ result and comparison
async function result(el, id) {
  const a = await getExamAttempt(id);
  if (!a) { el.innerHTML = `${crumbs('Not found')}<div class="card"><h2>Attempt not found</h2></div>`; return; }
  if (a.status !== 'marked') { location.hash = a.status === 'running' ? href('exams', 'take', a.id) : href('exams', 'mark', a.id); return; }
  const names = await chapterNames(); const r = a.result || computeResult(a);
  const same = (await listExamAttempts(a.examId)).filter((x) => x.id !== a.id && x.status === 'marked');
  const row = (label, c) => `<tr><td>${esc(label)}</td><td>${c.got} / ${c.max}</td><td>${c.max ? Math.round((c.got / c.max) * 100) : 0}%</td></tr>`;
  el.innerHTML = `${crumbs('Result')}<header class="page-head"><h1>${esc(a.title)}</h1><p>${when(a.startedAt)}${a.isPaper ? (a.verified ? ' · Verified paper' : ' · Practice paper (not verified)') : ''}</p></header>
    <section class="card"><h2>${r.got} out of ${r.total} (${r.pct}%)</h2><p>Time taken: ${mmss(r.timeSec)} of ${mmss(a.durationSec)}.</p><p><span class="badge ${r.basis === 'official' ? 'official' : 'warn'}">${esc(basisLabel(r))}</span></p>
      ${r.notMarked ? `<p class="notice">${r.notMarked} question${r.notMarked === 1 ? ' was' : 's were'} not marked and counted as 0.</p>` : ''}
      ${a.kind === 'cards' ? '<p class="sub">Your cards moved between boxes by the usual Leitner rules.</p>' : ''}</section>
    <section class="card"><h2>Marks by chapter</h2><div class="table-wrap"><table class="plain"><thead><tr><th>Chapter</th><th>Marks</th><th>%</th></tr></thead><tbody>${Object.entries(r.chap).map(([k, c]) => row(names.get(k) || 'Chapter', c)).join('')}</tbody></table></div></section>
    <section class="card"><h2>Marks by type of question</h2><div class="table-wrap"><table class="plain"><thead><tr><th>Type</th><th>Marks</th><th>%</th></tr></thead><tbody>${Object.entries(r.type).map(([k, c]) => row(k === 'card' ? 'Flashcards' : Q_TYPES[k] || k, c)).join('')}</tbody></table></div></section>
    <section class="card"><h2>Questions where you lost marks</h2>${r.lost.length ? `<ul class="lost">${r.lost.map((l) => `<li><strong>${l.got} / ${l.max}</strong> ${l.marked ? '' : '(not marked) '}${esc(l.text.slice(0, 160))}${l.text.length > 160 ? '…' : ''} <span class="sub">${esc(names.get(l.chapterId) || '')}${l.basis === 'self' ? ' · self-marked' : ''}</span></li>`).join('')}</ul>` : '<p class="empty">You did not lose any marks.</p>'}</section>
    <section class="card"><h2>Compare with another attempt</h2>${same.length ? `<div class="field"><label for="cmp">Another attempt at this ${a.isPaper ? 'paper' : 'test'}</label><select id="cmp"><option value="">Choose an attempt</option>${same.map((x) => `<option value="${esc(x.id)}">${esc(when(x.startedAt))}: ${x.result.got}/${x.result.total}</option>`).join('')}</select></div><div id="cmp-out"></div>` : '<p class="empty">Take this test again to compare. Use Start again on the Examination Mode page.</p>'}</section>
    <p><a class="btn-quiet" style="${linkBtn}" href="#/exams">Back to Examination Mode</a></p>`;
  el.querySelector('#cmp')?.addEventListener('change', (e) => {
    const o = same.find((x) => x.id === e.target.value), out = el.querySelector('#cmp-out'); if (!o) { out.innerHTML = ''; return; }
    const [x, y] = o.startedAt < a.startedAt ? [o, a] : [a, o]; const c = compareAttempts(x, y);
    const dd = (v) => (v === null ? 'not in both' : v > 0 ? `+${v} points (improved)` : v < 0 ? `${v} points (lower)` : 'no change');
    out.innerHTML = `<p>Earlier (${esc(when(x.startedAt))}) to later (${esc(when(y.startedAt))}).</p>
      <p>Score: ${c.pctA}% to ${c.pctB}%. Time taken: ${mmss(c.timeA)} to ${mmss(c.timeB)}.</p>
      <div class="table-wrap"><table class="plain"><thead><tr><th>Chapter</th><th>Earlier</th><th>Later</th><th>Change</th></tr></thead><tbody>${c.chapters.map((k) => `<tr><td>${esc(names.get(k.id) || 'Chapter')}</td><td>${k.a ?? '–'}${k.a === null ? '' : '%'}</td><td>${k.b ?? '–'}${k.b === null ? '' : '%'}</td><td>${dd(k.diff)}</td></tr>`).join('')}</tbody></table></div>`;
  });
}
