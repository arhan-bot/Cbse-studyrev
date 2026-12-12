// Question Bank: questions with a required source, filters, bookmarks, and an add/edit form.
// Nothing is built in. Every question was added by the student (or imported from the student's own file) with its source.
import { listChapters } from '../data/curriculum-store.js';
import { createQuestion, getQuestion, listQuestions, updateQuestion, softDeleteQuestion, setBookmark, Q_TYPES, Q_SOURCES, MAX_Q_TEXT, MAX_Q_ANSWER } from '../data/questions.js';
import { allSubjects } from './card-form.js';
import { mountPicker } from './formulas.js';
import { renderRich } from '../shell/math.js';
import { esc, href } from '../shell/util.js';

const qbOpts = (items, selected, blank) =>
  (blank ? `<option value="${''}">${esc(blank)}</option>` : '') + items.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(selected) ? 'selected' : ''}>${esc(l)}</option>`).join('');
const qbChapter = (c) => (c.label ? c.label + ' · ' : '') + c.title;
const qbCrumbs = (label) => `<nav class="fmCrumbs" aria-label="Breadcrumb"><a href="#/questions">Question Bank</a><span>›</span><span>${esc(label)}</span></nav>`;
const qbLink = 'text-decoration:none;display:inline-flex;align-items:center';

export async function renderQuestions(el, section, params = []) {
  const [page, id] = params;
  if (page === 'new') return qbForm(el, null);
  if (page === 'edit') return qbForm(el, id);
  return qbList(el);
}

// ------------------------------------------------------------------ list
async function qbList(el) {
  const subjects = await allSubjects();
  const f = { subjectId: '', chapterId: '', sourceKind: '', type: '', marks: '', status: '', bookmarked: false, search: '' };
  async function draw() {
    const chapters = f.subjectId ? await listChapters(f.subjectId) : [];
    if (f.chapterId && !chapters.some((c) => c.id === f.chapterId)) f.chapterId = '';
    const [items, everything] = await Promise.all([listQuestions(f), listQuestions({})]);
    const markValues = [...new Set(everything.map((q) => q.marks).filter((m) => m !== null))].sort((a, b) => a - b);
    const names = new Map();
    for (const sid of new Set(items.map((q) => q.subjectId))) for (const c of await listChapters(sid)) names.set(c.id, qbChapter(c));
    const hadFocus = document.activeElement?.id === 'qb-search';
    el.innerHTML = `
      <header class="page-head"><h1>Question Bank</h1><p>${items.length} question${items.length === 1 ? '' : 's'}. Every question shows where it comes from.</p></header>
      <div class="session-tools"><a class="btn" href="${href('questions', 'new')}" style="${qbLink}">Add a question</a>
        <a class="btn-quiet" href="${href('answers')}" style="${qbLink};padding:.4rem .9rem;min-height:44px;border-radius:var(--radius-sm)">My answers</a></div>
      <div class="session-tools">
        <div class="field"><label for="qb-subject">Subject</label><select id="qb-subject">${qbOpts(subjects.map((s) => [s.id, `Class ${s.classLevel} · ${s.name}`]), f.subjectId, 'All subjects')}</select></div>
        <div class="field"><label for="qb-chapter">Chapter</label><select id="qb-chapter" ${f.subjectId ? '' : 'disabled'}>${qbOpts(chapters.map((c) => [c.id, qbChapter(c)]), f.chapterId, 'All chapters')}</select></div>
        <div class="field"><label for="qb-source">Source</label><select id="qb-source">${qbOpts(Object.entries(Q_SOURCES), f.sourceKind, 'All sources')}</select></div>
        <div class="field"><label for="qb-type">Type</label><select id="qb-type">${qbOpts(Object.entries(Q_TYPES), f.type, 'All types')}</select></div>
        <div class="field"><label for="qb-marks">Marks</label><select id="qb-marks">${qbOpts(markValues.map((m) => [m, `${m} mark${m === 1 ? '' : 's'}`]), f.marks, 'Any marks')}</select></div>
        <div class="field"><label for="qb-status">Answered</label><select id="qb-status">${qbOpts([['answered', 'Answered'], ['unanswered', 'Not answered yet']], f.status, 'All')}</select></div>
        <div class="field"><label for="qb-search">Search</label><input type="search" id="qb-search" value="${esc(f.search)}" style="min-height:44px"></div>
        <label class="check"><input type="checkbox" id="qb-bm" ${f.bookmarked ? 'checked' : ''}> Bookmarked only</label>
      </div>
      ${items.length ? `<ul class="list">${items.map((q) => `
        <li class="row q-row" data-id="${esc(q.id)}">
          <div class="row-main plain">
            <span class="q-text">${renderRich(q.text.length > 400 ? q.text.slice(0, 400) + '…' : q.text)}</span>
            <span class="sub"><span class="badge official">${esc(Q_SOURCES[q.sourceKind])}</span> <span class="badge">${esc(Q_TYPES[q.type])}</span>${q.marks ? ` <span class="badge">${q.marks} mark${q.marks === 1 ? '' : 's'}</span>` : ''} ${esc(q.sourceNote)}</span>
            <span class="sub">${esc(names.get(q.chapterId) || '')}</span>
          </div>
          <div class="row-actions">
            <button type="button" class="btn-small" data-bm="${esc(q.id)}" aria-pressed="${q.bookmarked}" aria-label="Bookmark this question">${q.bookmarked ? '★ Bookmarked' : '☆ Bookmark'}</button>
            <a class="btn-small" href="${href('answers', 'write', q.id)}" style="${qbLink}">Write answer</a>
            <a class="btn-small" href="${href('questions', 'edit', q.id)}" style="${qbLink}">Edit</a>
            <button type="button" class="btn-small" data-del="${esc(q.id)}">Delete</button>
          </div></li>`).join('')}</ul>`
        : `<p class="empty">${everything.length ? 'No questions match these filters.' : 'No questions yet. Add one with its source, or import a Question/Answer file from Import and Export.'}</p>`}`;
    const on = (id, key, ev = 'change', val = (e) => e.target.value) => el.querySelector(id).addEventListener(ev, (e) => { f[key] = val(e); if (key === 'subjectId') f.chapterId = ''; draw(); });
    on('#qb-subject', 'subjectId'); on('#qb-chapter', 'chapterId'); on('#qb-source', 'sourceKind'); on('#qb-type', 'type'); on('#qb-marks', 'marks'); on('#qb-status', 'status');
    on('#qb-bm', 'bookmarked', 'change', (e) => e.target.checked);
    const search = el.querySelector('#qb-search');
    search.addEventListener('input', () => { f.search = search.value; clearTimeout(draw.t); draw.t = setTimeout(draw, 250); });
    if (hadFocus) { search.focus(); search.setSelectionRange(search.value.length, search.value.length); }
    el.querySelectorAll('[data-bm]').forEach((b) => b.addEventListener('click', async () => {
      const q = items.find((x) => x.id === b.dataset.bm); if (!q) return;
      const n = await setBookmark(q.id, !q.bookmarked);
      if (!n) return;
      q.bookmarked = n.bookmarked;
      if (f.bookmarked) return draw();           // the list is filtered by bookmark, so refresh it
      b.setAttribute('aria-pressed', String(n.bookmarked)); b.textContent = n.bookmarked ? '★ Bookmarked' : '☆ Bookmark';
    }));
    el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('Delete this question? Your answers to it are kept.')) return;
      await softDeleteQuestion(b.dataset.del); draw();
    }));
  }
  await draw();
}

// ------------------------------------------------------------------ add / edit
async function qbForm(el, id) {
  const stored = id ? await getQuestion(id) : null;
  if (id && !stored) { el.innerHTML = `${qbCrumbs('Not found')}<div class="card"><h2>Question not found</h2><p class="empty">It does not exist or was deleted.</p></div>`; return; }
  const subjects = await allSubjects();
  const state = { subjectId: stored?.subjectId || subjects[0]?.id || '', chapterId: stored?.chapterId || '', topicId: stored?.topicId || '' };
  el.innerHTML = `${qbCrumbs(stored ? 'Edit question' : 'Add a question')}
    <form class="card-form" novalidate>
      <div class="form-grid" id="picker"></div>
      <div class="form-grid">
        <div class="field"><label for="q-type">Type</label><select id="q-type">${qbOpts(Object.entries(Q_TYPES), stored?.type || 'short')}</select></div>
        <div class="field"><label for="q-marks">Marks (optional)</label><input type="number" id="q-marks" min="1" max="100" step="1" inputmode="numeric" value="${stored?.marks ?? ''}"></div>
      </div>
      <div class="field"><label for="q-text">Question</label><textarea id="q-text" rows="5" maxlength="${MAX_Q_TEXT}">${esc(stored?.text || '')}</textarea>
        <p class="sub">For multiple choice, write the options under the question. Maths: $x^2$.</p></div>
      <fieldset class="field"><legend class="label">Where does this question come from? (required)</legend>
        <div class="form-grid">
          <div class="field"><label for="q-skind">Source</label><select id="q-skind">${qbOpts(Object.entries(Q_SOURCES), stored?.sourceKind || '', 'Choose the source')}</select></div>
          <div class="field"><label for="q-snote">Exactly where</label><input type="text" id="q-snote" maxlength="300" value="${esc(stored?.sourceNote || '')}" placeholder="For example: NCERT Class 11 Economics, Chapter 3, Exercise 4"></div>
        </div><p class="sub">Only questions from NCERT, official CBSE material, or a bank you uploaded belong here. The app never writes questions for you.</p></fieldset>
      <div class="field"><label for="q-ans">Official answer or marking scheme (optional)</label><textarea id="q-ans" rows="5" maxlength="${MAX_Q_ANSWER}">${esc(stored?.officialAnswer || '')}</textarea>
        <p class="sub">Add this only if your source gives it. It is shown after you answer, and the AI uses it as its reference.</p></div>
      <p class="form-error" id="q-err" role="alert"></p>
      <div class="session-tools"><button class="btn" type="submit">Save question</button><a class="btn-quiet" href="#/questions" style="${qbLink};padding:.4rem .9rem;min-height:44px;border-radius:var(--radius-sm)">Cancel</a></div>
    </form>`;
  await mountPicker(el.querySelector('#picker'), state);
  el.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = el.querySelector('#q-err'); err.textContent = '';
    const fields = { ...state, type: el.querySelector('#q-type').value, marks: el.querySelector('#q-marks').value, text: el.querySelector('#q-text').value,
      sourceKind: el.querySelector('#q-skind').value, sourceNote: el.querySelector('#q-snote').value, officialAnswer: el.querySelector('#q-ans').value };
    try { if (stored) await updateQuestion(stored.id, fields); else await createQuestion(fields); location.hash = '#/questions'; }
    catch (ex) { err.textContent = ex.message; }
  });
}
