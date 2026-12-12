import { listSubjects, listChapters, listTopics } from '../data/curriculum-store.js';
import { createCard, updateCard, prepareImage, FORMATS, SOURCES } from '../data/flashcards.js';
import { getSetting } from '../data/settings.js';
import { renderRich } from '../shell/math.js';
import { esc } from '../shell/util.js';
import { openDrawDialog } from './ink-editor.js';

const opts = (items, selected, blank) =>
  (blank ? `<option value="">${esc(blank)}</option>` : '') +
  items.map(([v, label]) => `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(label)}</option>`).join('');

export async function allSubjects() {
  const [a, b] = await Promise.all([listSubjects('11'), listSubjects('12')]);
  const preferred = getSetting('classLevel');
  const all = [...a, ...b];
  return preferred ? [...all.filter((s) => s.classLevel === preferred), ...all.filter((s) => s.classLevel !== preferred)] : all;
}

const HINTS = {
  qa: 'Write the question and its answer.',
  definition: 'Use the NCERT definition and terminology. Mark key terms like __this__ to underline them.',
  numerical: 'Put the problem in the question. Write the solution one step per line; use $...$ for formulas.',
  image: 'Upload the diagram or graph, then ask the question about it.',
  long: 'Write a structured CBSE-style answer: headings, points, examples. Mark keywords like __this__.',
};

// mode 'create': Add card button. mode 'edit' (card given): every change saves automatically.
export async function mountCardForm(el, { card = null, defaults = {}, onSaved = () => {} } = {}) {
  const editing = !!card;
  const subjects = await allSubjects();
  const state = {
    subjectId: card?.subjectId || defaults.subjectId || subjects[0]?.id || '',
    chapterId: card?.chapterId || defaults.chapterId || '',
    topicId: card?.topicId || defaults.topicId || '',
    format: card?.format || defaults.format || 'qa',
    source: card?.source || defaults.source || 'Student-created',
    sourceNote: card?.sourceNote || defaults.sourceNote || '',
    question: card?.question || '', answer: card?.answer || '',
    explanation: card?.explanation || '', hint: card?.hint || '',
    image: card?.image || null,
  };

  if (!subjects.length) {
    el.innerHTML = '<p class="empty">Add a subject first in My Subjects.</p>';
    return;
  }

  async function draw() {
    const chapters = state.subjectId ? await listChapters(state.subjectId) : [];
    if (!chapters.some((c) => c.id === state.chapterId)) { state.chapterId = chapters[0]?.id || ''; state.topicId = ''; }
    const topics = state.chapterId ? await listTopics(state.chapterId) : [];
    if (state.topicId && !topics.some((t) => t.id === state.topicId)) state.topicId = '';

    el.innerHTML = `
    <form class="card-form" novalidate>
      <div class="form-grid">
        <div class="field"><label for="f-subject">Subject</label>
          <select id="f-subject">${opts(subjects.map((s) => [s.id, `Class ${s.classLevel} · ${s.name}`]), state.subjectId)}</select></div>
        <div class="field"><label for="f-chapter">Chapter</label>
          <select id="f-chapter">${opts(chapters.map((c) => [c.id, (c.label ? c.label + ' · ' : '') + c.title]), state.chapterId)}</select></div>
        <div class="field"><label for="f-topic">Topic (optional)</label>
          <select id="f-topic">${opts(topics.map((t) => [t.id, t.title]), state.topicId, 'No specific topic')}</select></div>
        <div class="field"><label for="f-format">Card format</label>
          <select id="f-format">${opts(Object.entries(FORMATS), state.format)}</select></div>
      </div>
      <p class="sub" id="format-hint">${esc(HINTS[state.format])}</p>

      <div class="field"><label for="f-question">Question</label>
        <textarea id="f-question" rows="3">${esc(state.question)}</textarea>
        <div class="preview" id="pv-question" aria-live="off"></div></div>
      ${state.format === 'image' || state.image ? `
      <div class="field"><span class="label">Image</span>
        <input id="f-image" type="file" accept="image/*">
        ${state.image ? `<div class="img-wrap"><img src="${state.image}" alt="Attached to this card"><button type="button" class="btn-small" id="img-remove">Remove image</button></div>` : ''}
      </div>` : `<div class="field"><button type="button" class="btn-small" id="img-add">Add an image</button></div>`}
      <div class="field"><button type="button" class="btn-small" id="img-draw">${state.image ? 'Draw a picture instead' : 'Draw a picture'}</button></div>
      <div class="field"><label for="f-answer">Answer</label>
        <textarea id="f-answer" rows="${state.format === 'long' || state.format === 'numerical' ? 7 : 3}">${esc(state.answer)}</textarea>
        <div class="preview" id="pv-answer"></div></div>
      <div class="field"><label for="f-explanation">Explanation</label>
        <textarea id="f-explanation" rows="2">${esc(state.explanation)}</textarea></div>
      <div class="field"><label for="f-hint">Hint (helps recall without giving the answer away)</label>
        <textarea id="f-hint" rows="2">${esc(state.hint)}</textarea></div>
      <div class="form-grid">
        <div class="field"><label for="f-source">Source of this question</label>
          <select id="f-source">${opts(SOURCES.map((s) => [s, s]), state.source)}</select></div>
        ${state.source === 'Other' ? `<div class="field"><label for="f-source-note">Describe the source</label><input id="f-source-note" type="text" value="${esc(state.sourceNote)}" maxlength="160"></div>` : ''}
      </div>
      <p class="form-error" id="f-error" role="alert"></p>
      ${editing ? '<p class="sub" id="f-status" role="status">Changes save automatically.</p>'
                : '<button class="btn" type="submit">Add card</button> <span class="sub" id="f-status" role="status"></span>'}
    </form>`;
    wire();
    refreshPreviews();
  }

  function refreshPreviews() {
    el.querySelector('#pv-question').innerHTML = state.question.includes('$') || state.question.includes('__') ? renderRich(state.question) : '';
    el.querySelector('#pv-answer').innerHTML = state.answer.includes('$') || state.answer.includes('__') ? renderRich(state.answer) : '';
  }

  let timer = null;
  const status = (msg) => { const s = el.querySelector('#f-status'); if (s) s.textContent = msg; };
  const error = (msg) => { const e = el.querySelector('#f-error'); if (e) e.textContent = msg; };

  function scheduleSave() {
    if (!editing) return;
    clearTimeout(timer);
    status('Saving…');
    timer = setTimeout(save, 500);
  }
  async function save() {
    try {
      const saved = await updateCard(card.id, state);
      error(''); status('Saved');
      onSaved(saved);
    } catch (e) { error(e.message); status('Not saved yet. Fix the problem above.'); }
  }

  function wire() {
    const q = (id) => el.querySelector(id);
    for (const [id, key] of [['#f-question', 'question'], ['#f-answer', 'answer'], ['#f-explanation', 'explanation'], ['#f-hint', 'hint'], ['#f-source-note', 'sourceNote']]) {
      q(id)?.addEventListener('input', (e) => { state[key] = e.target.value; refreshPreviews(); scheduleSave(); });
    }
    q('#f-subject').addEventListener('change', async (e) => { state.subjectId = e.target.value; state.chapterId = ''; state.topicId = ''; await draw(); scheduleSave(); });
    q('#f-chapter').addEventListener('change', async (e) => { state.chapterId = e.target.value; state.topicId = ''; await draw(); scheduleSave(); });
    q('#f-topic').addEventListener('change', (e) => { state.topicId = e.target.value; scheduleSave(); });
    q('#f-format').addEventListener('change', async (e) => { state.format = e.target.value; await draw(); scheduleSave(); });
    q('#f-source').addEventListener('change', async (e) => { state.source = e.target.value; await draw(); scheduleSave(); });
    q('#img-add')?.addEventListener('click', () => { state.showImage = true; state.image = state.image || null; el.querySelector('#img-add').replaceWith(Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', id: 'f-image' })); wireImage(); });
    wireImage();
    q('#img-draw')?.addEventListener('click', async () => {
      if (state.image && !confirm('Replace the current image with a new drawing?')) return;
      const url = await openDrawDialog();
      if (!url) return;
      state.image = url; await draw(); scheduleSave();
    });
    q('#img-remove')?.addEventListener('click', async () => { state.image = null; await draw(); scheduleSave(); });
    el.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await createCard(state);
        error(''); status('Card added. You can add another.');
        Object.assign(state, { question: '', answer: '', explanation: '', hint: '', image: null });
        await draw();
        status('Card added. You can add another.');
        onSaved();
      } catch (ex) { error(ex.message); }
    });
  }

  function wireImage() {
    const input = el.querySelector('#f-image');
    if (!input) return;
    input.addEventListener('change', async () => {
      try {
        state.image = await prepareImage(input.files[0]);
        await draw(); scheduleSave();
      } catch (ex) { error(ex.message); }
    });
  }

  await draw();
}
