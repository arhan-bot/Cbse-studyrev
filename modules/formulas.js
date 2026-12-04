// Formula Library: browse, add, edit, delete, and find formulas in notes, cards and imported text.
// Found formulas are only suggestions. Nothing is saved until the student approves it.
import { listChapters, listTopics } from '../data/curriculum-store.js';
import { createFormula, createFormulas, getFormula, listFormulas, updateFormula, softDeleteFormula, existingFormulaKeys, MAX_FORMULA } from '../data/formulas.js';
import { findFormulas, normaliseFormula } from '../data/formula-find.js';
import { listNotes } from '../data/notes.js';
import { listCards } from '../data/flashcards.js';
import { listImports, getExtract } from '../data/imports.js';
import { allSubjects } from './card-form.js';
import { mathToMathML } from '../shell/math.js';
import { esc, href } from '../shell/util.js';

const fmOpts = (items, selected, blank) =>
  (blank ? `<option value="">${esc(blank)}</option>` : '') +
  items.map(([v, l]) => `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(l)}</option>`).join('');
const chapterTitle = (c) => (c.label ? c.label + ' · ' : '') + c.title;
const fmCrumbs = (label) => `<nav class="fmCrumbs" aria-label="Breadcrumb"><a href="#/formulas">Formula Library</a><span>›</span><span>${esc(label)}</span></nav>`;

export async function renderFormulas(el, section, params = []) {
  const [page, id] = params;
  if (page === 'new') return renderForm(el, null);
  if (page === 'edit') return renderForm(el, id);
  if (page === 'find') return renderFind(el);
  return renderFormulaLibrary(el);
}

// ------------------------------------------------------------------ library
async function renderFormulaLibrary(el) {
  const subjects = await allSubjects();
  const filter = { subjectId: '', chapterId: '', search: '' };
  async function draw() {
    const chapters = filter.subjectId ? await listChapters(filter.subjectId) : [];
    if (filter.chapterId && !chapters.some((c) => c.id === filter.chapterId)) filter.chapterId = '';
    const items = await listFormulas(filter);
    const names = new Map();
    for (const sid of new Set(items.map((f) => f.subjectId))) for (const c of await listChapters(sid)) names.set(c.id, chapterTitle(c));
    const hadFocus = document.activeElement?.id === 'fl-search';
    el.innerHTML = `
      <header class="page-head"><h1>Formula Library</h1><p>${items.length} formula${items.length === 1 ? '' : 's'}</p></header>
      <div class="session-tools">
        <a class="btn" href="${href('formulas', 'new')}" style="text-decoration:none;display:inline-flex;align-items:center">Add a formula</a>
        <a class="btn-quiet" href="${href('formulas', 'find')}" style="text-decoration:none;display:inline-flex;align-items:center;padding:.4rem .9rem;min-height:44px;border-radius:var(--radius-sm)">Find formulas in my material</a>
      </div>
      <div class="session-tools">
        <div class="field"><label for="fl-subject">Subject</label><select id="fl-subject">${fmOpts(subjects.map((s) => [s.id, `Class ${s.classLevel} · ${s.name}`]), filter.subjectId, 'All subjects')}</select></div>
        <div class="field"><label for="fl-chapter">Chapter</label><select id="fl-chapter" ${filter.subjectId ? '' : 'disabled'}>${fmOpts(chapters.map((c) => [c.id, chapterTitle(c)]), filter.chapterId, 'All chapters')}</select></div>
        <div class="field"><label for="fl-search">Search</label><input type="search" id="fl-search" value="${esc(filter.search)}" style="min-height:44px"></div>
      </div>
      ${items.length ? `<ul class="list">${items.map((f) => `
        <li class="row formula-row">
          <div class="row-main plain">
            <span class="row-title">${esc(f.name)}</span>
            <span class="formula-show">${mathToMathML(f.formula, false)}</span>
            ${f.note ? `<span class="sub">${esc(f.note)}</span>` : ''}
            <span class="sub">${esc(names.get(f.chapterId) || '')}${f.sourceNote ? ' · ' + esc(f.sourceNote) : ''}</span>
          </div>
          <div class="row-actions"><a class="btn-small" href="${href('formulas', 'edit', f.id)}" style="text-decoration:none;display:inline-flex;align-items:center">Edit</a>
            <button type="button" class="btn-small" data-del="${esc(f.id)}">Delete</button></div>
        </li>`).join('')}</ul>`
        : '<p class="empty">No formulas yet. Add one by hand, or use “Find formulas in my material”.</p>'}`;
    el.querySelector('#fl-subject').addEventListener('change', (e) => { filter.subjectId = e.target.value; filter.chapterId = ''; draw(); });
    el.querySelector('#fl-chapter').addEventListener('change', (e) => { filter.chapterId = e.target.value; draw(); });
    const search = el.querySelector('#fl-search');
    search.addEventListener('input', () => { filter.search = search.value; clearTimeout(draw.t); draw.t = setTimeout(draw, 250); });
    if (hadFocus) { search.focus(); search.setSelectionRange(search.value.length, search.value.length); }
    el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      const f = items.find((x) => x.id === b.dataset.del);
      if (!f || !confirm(`Delete the formula "${f.name}"?`)) return;
      await softDeleteFormula(f.id); draw();
    }));
  }
  await draw();
}

// ------------------------------------------------------------------ shared: subject / chapter / topic pickers
export async function mountPicker(host, state, onChange = () => {}) {
  const subjects = await allSubjects();
  async function draw() {
    const chapters = state.subjectId ? await listChapters(state.subjectId) : [];
    if (!chapters.some((c) => c.id === state.chapterId)) { state.chapterId = ''; state.topicId = ''; }
    const topics = state.chapterId ? await listTopics(state.chapterId) : [];
    if (!topics.some((t) => t.id === state.topicId)) state.topicId = '';
    host.innerHTML = `
      <div class="field"><label for="pk-subject">Subject</label><select id="pk-subject">${fmOpts(subjects.map((s) => [s.id, `Class ${s.classLevel} · ${s.name}`]), state.subjectId, 'Choose a subject')}</select></div>
      <div class="field"><label for="pk-chapter">Chapter</label><select id="pk-chapter" ${state.subjectId ? '' : 'disabled'}>${fmOpts(chapters.map((c) => [c.id, chapterTitle(c)]), state.chapterId, 'Choose a chapter')}</select></div>
      <div class="field"><label for="pk-topic">Topic (optional)</label><select id="pk-topic" ${state.chapterId ? '' : 'disabled'}>${fmOpts(topics.map((t) => [t.id, t.title]), state.topicId, 'No specific topic')}</select></div>`;
    host.querySelector('#pk-subject').addEventListener('change', async (e) => { state.subjectId = e.target.value; state.chapterId = ''; state.topicId = ''; await draw(); onChange(); });
    host.querySelector('#pk-chapter').addEventListener('change', async (e) => { state.chapterId = e.target.value; state.topicId = ''; await draw(); onChange(); });
    host.querySelector('#pk-topic').addEventListener('change', (e) => { state.topicId = e.target.value; onChange(); });
  }
  await draw();
}
const preview = (f) => (String(f).trim() ? mathToMathML(String(f).trim(), false) : '');

// ------------------------------------------------------------------ add / edit
async function renderForm(el, id) {
  const stored = id ? await getFormula(id) : null;
  if (id && !stored) { el.innerHTML = `${fmCrumbs('Not found')}<div class="card"><h2>Formula not found</h2><p class="empty">It does not exist or was deleted.</p></div>`; return; }
  const subjects = await allSubjects();
  const state = {
    subjectId: stored?.subjectId || subjects[0]?.id || '', chapterId: stored?.chapterId || '', topicId: stored?.topicId || '',
    name: stored?.name || '', formula: stored?.formula || '', note: stored?.note || '', sourceNote: stored?.sourceNote || '',
  };
  el.innerHTML = `${fmCrumbs(stored ? 'Edit formula' : 'Add a formula')}
    <form class="card-form" novalidate>
      <div class="form-grid" id="picker"></div>
      <div class="field"><label for="fm-name">Name</label><input type="text" id="fm-name" maxlength="120"></div>
      <div class="field"><label for="fm-formula">Formula</label>
        <textarea id="fm-formula" rows="2" maxlength="${MAX_FORMULA}"></textarea>
        <p class="sub">Write it without dollar signs. For example: \\frac{a}{b}, x^2, Q_d, \\times, \\text{words}.</p>
        <div class="preview" id="fm-preview" aria-live="off"></div></div>
      <div class="field"><label for="fm-note">What the letters mean (optional)</label><textarea id="fm-note" rows="2" maxlength="500"></textarea></div>
      <div class="field"><label for="fm-source">Where it comes from (optional)</label><input type="text" id="fm-source" maxlength="300"></div>
      <p class="form-error" id="fm-err" role="alert"></p>
      <div class="session-tools"><button class="btn" type="submit">Save formula</button><a class="btn-quiet" href="#/formulas" style="text-decoration:none;display:inline-flex;align-items:center;padding:.4rem .9rem;min-height:44px;border-radius:var(--radius-sm)">Cancel</a></div>
    </form>`;
  const q = (s) => el.querySelector(s);
  q('#fm-name').value = state.name; q('#fm-formula').value = state.formula; q('#fm-note').value = state.note; q('#fm-source').value = state.sourceNote;
  const show = () => { q('#fm-preview').innerHTML = preview(q('#fm-formula').value); };
  q('#fm-formula').addEventListener('input', show); show();
  await mountPicker(q('#picker'), state);
  q('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fields = { ...state, name: q('#fm-name').value, formula: q('#fm-formula').value, note: q('#fm-note').value, sourceNote: q('#fm-source').value };
    try {
      if (stored) await updateFormula(stored.id, fields); else await createFormula(fields);
      location.hash = '#/formulas';
    } catch (ex) { q('#fm-err').textContent = ex.message; }
  });
}

// ------------------------------------------------------------------ find formulas
async function renderFind(el) {
  const subjects = await allSubjects();
  const [notes, imports] = await Promise.all([listNotes(), listImports()]);
  const state = { source: 'notes', item: '', subjectId: subjects[0]?.id || '', chapterId: '', topicId: '' };
  let found = null; // [{ name, formula, kind, dup, include }]

  el.innerHTML = `${fmCrumbs('Find formulas')}
    <div class="card-form">
      <p class="sub">The app looks for lines like “Name = expression” and for maths you wrote between dollar signs. It is a local search, not AI, so it can miss formulas or suggest wrong ones. You check every result before anything is saved.</p>
      <div class="field"><span class="label">Look in</span>
        <div class="seg" role="radiogroup" aria-label="Where to look">
          <label><input type="radio" name="fsrc" value="notes" checked><span>My notes</span></label>
          <label><input type="radio" name="fsrc" value="cards"><span>Flashcards</span></label>
          <label><input type="radio" name="fsrc" value="imports"><span>Imported files</span></label></div></div>
      <div class="field" id="item-wrap"></div>
      <p class="sub">Save found formulas into:</p>
      <div class="form-grid" id="picker"></div>
      <p class="sub" id="cards-hint" hidden>Flashcards in the chosen subject (and chapter, if you pick one) are searched.</p>
      <p class="form-error" id="ff-err" role="alert"></p>
      <div class="session-tools"><button type="button" class="btn" id="ff-go">Find formulas</button></div>
      <div id="ff-results"></div>
    </div>`;
  const q = (s) => el.querySelector(s);
  const err = (m) => { q('#ff-err').textContent = m || ''; };

  function drawItem() {
    const wrap = q('#item-wrap');
    q('#cards-hint').hidden = state.source !== 'cards';
    if (state.source === 'cards') { wrap.innerHTML = ''; return; }
    const list = state.source === 'notes' ? notes.map((n) => [n.id, n.title]) : imports.map((i) => [i.id, i.name]);
    wrap.innerHTML = `<label for="ff-item">${state.source === 'notes' ? 'Which note' : 'Which file'}</label>
      <select id="ff-item">${fmOpts(list, state.item, state.source === 'notes' ? 'All my notes' : 'All imported files')}</select>`;
    q('#ff-item').addEventListener('change', async (e) => {
      state.item = e.target.value;
      const n = state.source === 'notes' && notes.find((x) => x.id === state.item);
      if (n && n.subjectId) { Object.assign(state, { subjectId: n.subjectId, chapterId: n.chapterId, topicId: n.topicId }); await mountPicker(q('#picker'), state); }
    });
  }
  el.querySelectorAll('input[name=fsrc]').forEach((r) => r.addEventListener('change', () => { state.source = r.value; state.item = ''; found = null; q('#ff-results').innerHTML = ''; drawItem(); }));
  drawItem();
  await mountPicker(q('#picker'), state);

  async function gather() {
    if (state.source === 'notes') {
      const list = state.item ? notes.filter((n) => n.id === state.item) : notes;
      return list.map((n) => ({ from: `Note: ${n.title}`, text: n.blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n') }));
    }
    if (state.source === 'cards') {
      const cards = await listCards({ subjectId: state.subjectId, chapterId: state.chapterId });
      return cards.map((c) => ({ from: 'Flashcard', text: [c.question, c.answer, c.explanation].join('\n') }));
    }
    const list = state.item ? imports.filter((i) => i.id === state.item) : imports;
    const out = [];
    for (const i of list) { const ex = await getExtract(i.extractId); out.push({ from: `Imported: ${i.name}`, text: (ex?.sections || []).filter((s) => s.include).map((s) => s.text).join('\n') }); }
    return out;
  }

  q('#ff-go').addEventListener('click', async () => {
    err('');
    if (!state.subjectId || !state.chapterId) { err('Choose the subject and chapter to save into first.'); return; }
    const taken = await existingFormulaKeys(state.chapterId);
    const seen = new Set(); found = [];
    for (const part of await gather()) {
      for (const f of findFormulas(part.text)) {
        const key = normaliseFormula(f.formula);
        if (seen.has(key)) continue; seen.add(key);
        found.push({ ...f, from: part.from, dup: taken.has(key), include: !taken.has(key) });
      }
    }
    drawResults();
  });

  function drawResults() {
    const box = q('#ff-results');
    if (!found.length) { box.innerHTML = '<p class="empty">No formulas were found here. You can still add formulas by hand.</p>'; return; }
    box.innerHTML = `<h2 class="part-head">${found.length} possible formula${found.length === 1 ? '' : 's'}. Tick the ones to keep and fix any mistakes.</h2>
      <ul class="list">${found.map((f, i) => `
        <li class="card draft" data-i="${i}">
          <label class="approve"><input type="checkbox" data-inc ${f.include ? 'checked' : ''} ${f.dup ? 'disabled' : ''}> ${f.dup ? 'Already in this chapter’s library' : 'Keep this formula'}</label>
          <label>Name<input type="text" data-name maxlength="120" value="${esc(f.name)}"></label>
          <label>Formula<textarea rows="2" data-formula maxlength="${MAX_FORMULA}">${esc(f.formula)}</textarea></label>
          <div class="preview" data-pv>${preview(f.formula)}</div>
          <p class="sub">${esc(f.from)}</p>
        </li>`).join('')}</ul>
      <p class="form-error" id="sv-err" role="alert"></p>
      <div class="session-tools"><button type="button" class="btn" id="ff-save"></button></div>`;
    const count = () => found.filter((f) => f.include).length;
    const label = () => { q('#ff-save').textContent = `Save ${count()} formula${count() === 1 ? '' : 's'}`; q('#ff-save').disabled = !count(); };
    box.querySelectorAll('.draft').forEach((li) => {
      const f = found[Number(li.dataset.i)];
      li.querySelector('[data-inc]').addEventListener('change', (e) => { f.include = e.target.checked; label(); });
      li.querySelector('[data-name]').addEventListener('input', (e) => { f.name = e.target.value; });
      li.querySelector('[data-formula]').addEventListener('input', (e) => { f.formula = e.target.value; li.querySelector('[data-pv]').innerHTML = preview(f.formula); });
    });
    label();
    q('#ff-save').addEventListener('click', async () => {
      const chosen = found.filter((f) => f.include);
      try {
        await createFormulas(chosen.map((f) => ({ subjectId: state.subjectId, chapterId: state.chapterId, topicId: state.topicId, name: f.name, formula: f.formula, sourceNote: f.from })));
        location.hash = '#/formulas';
      } catch (ex) { q('#sv-err').textContent = ex.message; }
    });
  }
}
