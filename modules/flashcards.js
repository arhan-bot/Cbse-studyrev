import { listChapters } from '../data/curriculum-store.js';
import {
  listCards, boxCounts, retireCard, restoreCard, deleteCard, getCard, mistakesCollection, FORMATS,
} from '../data/flashcards.js';
import { shuffle, invalidBoxCards } from '../data/leitner.js';
import { renderRich } from '../shell/math.js';
import { esc, href } from '../shell/util.js';
import { allSubjects, mountCardForm } from './card-form.js';
import { renderRevise } from './revise.js';

export async function renderFlashcards(el, section, params = []) {
  const [page, id] = params;
  if (page === 'revise') return renderRevise(el);
  if (page === 'library') return renderLibrary(el);
  if (page === 'new') return renderNew(el);
  if (page === 'edit') return renderEdit(el, id);
  if (page === 'mistakes') return renderMistakes(el);
  return renderHub(el);
}

const crumbs = (label) => `<nav class="crumbs" aria-label="Breadcrumb"><a href="#/flashcards">Flashcards</a><span>›</span><span>${esc(label)}</span></nav>`;

async function renderHub(el) {
  const [counts, retired] = await Promise.all([boxCounts(), listCards({ status: 'retired' })]);
  const mistakes = await mistakesCollection();
  const link = (to, title, text) => `<a class="card hub-link" href="${href('flashcards', to)}"><h2>${title}</h2><p class="sub">${text}</p></a>`;
  el.innerHTML = `
    <header class="page-head"><h1>Flashcards / Revision</h1><p>${counts.total} active cards · ${retired.length} retired</p></header>
    <div class="boxes" style="margin-bottom:1rem">
      ${[1, 2, 3].map((b) => `<div class="box b${b}"><p class="big">${counts[b]}</p><p class="sub">Box ${b}</p></div>`).join('')}
    </div>
    <div class="dash-grid">
      ${link('revise', 'Revise', 'Start a revision session')}
      ${link('new', 'Add a card', 'Create a flashcard by hand')}
      ${link('library', 'Library', 'Browse, edit, retire and restore cards')}
      ${link('mistakes', 'Mistakes Collection', `${mistakes.length} cards answered incorrectly at least once`)}
    </div>`;
}

// ------------------------------------------------------------------ library
let lib = { subjectId: '', chapterId: '', box: '', status: 'active', shuffled: null, limit: 50 };

async function renderLibrary(el) {
  const subjects = await allSubjects();
  const chapters = lib.subjectId ? await listChapters(lib.subjectId) : [];
  const names = new Map(subjects.map((s) => [s.id, `Class ${s.classLevel} · ${s.name}`]));
  let cards = await listCards({ status: lib.status, subjectId: lib.subjectId || undefined, chapterId: lib.chapterId || undefined, box: lib.box || undefined });
  cards.sort((a, b) => b.createdAt - a.createdAt);
  if (lib.shuffled) { const rank = new Map(lib.shuffled.map((id, i) => [id, i])); cards = cards.slice().sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9)); }
  const damaged = invalidBoxCards(await listCards({ status: lib.status }));
  const shown = cards.slice(0, lib.limit);

  const rows = shown.map((c) => `<li class="row card-row">
      <div class="row-main plain">
        <div class="clamp">${renderRich(c.question)}</div>
        <span class="sub">${esc(names.get(c.subjectId) || '')} · ${esc(FORMATS[c.format])} · ${[1, 2, 3].includes(c.box) ? 'Box ' + c.box : '<strong>invalid box</strong>'}${c.stats.attempts ? ` · ${c.stats.correct}/${c.stats.attempts} correct` : ''}</span>
      </div>
      <span class="row-actions">
        <a class="btn-small" style="text-decoration:none;display:inline-flex;align-items:center" href="${href('flashcards', 'edit', c.id)}">Edit</a>
        ${c.status === 'active' ? `<button type="button" class="btn-small" data-retire="${esc(c.id)}">Retire</button>` : `<button type="button" class="btn-small" data-restore="${esc(c.id)}">Restore</button>`}
        <button type="button" class="btn-small" data-delete="${esc(c.id)}">Delete</button>
      </span></li>`).join('');

  el.innerHTML = `
    ${crumbs('Library')}
    <header class="page-head"><h1>Library</h1><p>${cards.length} ${lib.status} cards</p></header>
    ${damaged.length ? `<p class="notice" role="alert">${damaged.length} card(s) have a damaged box value. They are left out of revision until fixed.</p>` : ''}
    <div class="form-grid filters">
      <div class="field"><label for="l-subject">Subject</label><select id="l-subject"><option value="">All</option>${subjects.map((s) => `<option value="${esc(s.id)}" ${s.id === lib.subjectId ? 'selected' : ''}>${esc(names.get(s.id))}</option>`).join('')}</select></div>
      <div class="field"><label for="l-chapter">Chapter</label><select id="l-chapter" ${lib.subjectId ? '' : 'disabled'}><option value="">All</option>${chapters.map((c) => `<option value="${esc(c.id)}" ${c.id === lib.chapterId ? 'selected' : ''}>${esc((c.label ? c.label + ' · ' : '') + c.title)}</option>`).join('')}</select></div>
      <div class="field"><label for="l-box">Box</label><select id="l-box"><option value="">All</option>${[1, 2, 3].map((b) => `<option value="${b}" ${String(b) === String(lib.box) ? 'selected' : ''}>Box ${b}</option>`).join('')}</select></div>
      <div class="field"><label for="l-status">Show</label><select id="l-status"><option value="active" ${lib.status === 'active' ? 'selected' : ''}>Active cards</option><option value="retired" ${lib.status === 'retired' ? 'selected' : ''}>Retired cards</option></select></div>
    </div>
    <div class="session-tools"><button type="button" class="btn-small" id="l-shuffle">Shuffle order</button><a class="btn" style="text-decoration:none" href="${href('flashcards', 'new')}">Add a card</a></div>
    <ul class="list" style="margin-top:1rem">${rows || '<li class="empty">No cards here yet.</li>'}</ul>
    ${cards.length > shown.length ? '<p><button type="button" class="btn-quiet" id="l-more">Show more</button></p>' : ''}
    <p class="form-error" id="err" role="alert"></p>`;

  const redraw = () => renderLibrary(el);
  el.querySelector('#l-subject').addEventListener('change', (e) => { lib.subjectId = e.target.value; lib.chapterId = ''; lib.limit = 50; redraw(); });
  el.querySelector('#l-chapter').addEventListener('change', (e) => { lib.chapterId = e.target.value; lib.limit = 50; redraw(); });
  el.querySelector('#l-box').addEventListener('change', (e) => { lib.box = e.target.value; lib.limit = 50; redraw(); });
  el.querySelector('#l-status').addEventListener('change', (e) => { lib.status = e.target.value; lib.limit = 50; redraw(); });
  el.querySelector('#l-shuffle').addEventListener('click', () => { lib.shuffled = shuffle(cards.map((c) => c.id)); redraw(); });
  el.querySelector('#l-more')?.addEventListener('click', () => { lib.limit += 50; redraw(); });
  const act = (sel, attr, fn, confirmMsg) => el.querySelectorAll(sel).forEach((b) => b.addEventListener('click', async () => {
    if (confirmMsg && !confirm(confirmMsg)) return;
    try { await fn(b.getAttribute(attr)); redraw(); } catch (e) { el.querySelector('#err').textContent = e.message; }
  }));
  act('[data-retire]', 'data-retire', retireCard, 'Retire this card? It stays saved with its history and leaves revision until you restore it.');
  act('[data-restore]', 'data-restore', restoreCard);
  act('[data-delete]', 'data-delete', deleteCard, 'Delete this card? Its revision history is kept.');
}

// ------------------------------------------------------------------ add / edit
async function renderNew(el) {
  el.innerHTML = `${crumbs('Add a card')}<header class="page-head"><h1>Add a card</h1></header><div id="form-host"></div>`;
  await mountCardForm(el.querySelector('#form-host'));
}

async function renderEdit(el, id) {
  const card = await getCard(id);
  if (!card) { el.innerHTML = `${crumbs('Edit')}<div class="card"><h2>Card not found</h2><p class="empty"><a href="#/flashcards/library">Back to the library</a></p></div>`; return; }
  el.innerHTML = `${crumbs('Edit card')}<header class="page-head"><h1>Edit card</h1><p>Box ${card.box} · ${card.stats.attempts} attempts. Editing never changes the box or history.</p></header><div id="form-host"></div>`;
  await mountCardForm(el.querySelector('#form-host'), { card });
}

// ------------------------------------------------------------------ mistakes
async function renderMistakes(el) {
  const items = await mistakesCollection();
  const when = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const rows = items.map(({ card, attempts, mistakes, lastMistakeAt }) => `
    <li class="card mistake">
      <div class="clamp">${renderRich(card.question)}</div>
      <p class="sub">${mistakes} mistake${mistakes === 1 ? '' : 's'} in ${attempts.length} attempts · last mistake ${esc(when(lastMistakeAt))} · now in Box ${card.box}${card.status === 'retired' ? ' · retired' : ''}</p>
      <details><summary>Review answer and history</summary>
        <div class="flash-a"><h3>Answer</h3><div>${renderRich(card.answer)}</div></div>
        ${card.explanation ? `<div class="flash-a"><h3>Explanation</h3><div>${renderRich(card.explanation)}</div></div>` : ''}
        ${card.hint ? `<div class="flash-a"><h3>Hint</h3><div>${renderRich(card.hint)}</div></div>` : ''}
        <ul class="history">${attempts.map((a) => `<li>${esc(when(a.at))} · ${a.correct ? 'correct' : '<strong>incorrect</strong>'} · Box ${a.boxBefore} → ${a.boxAfter}</li>`).join('')}</ul>
        <a href="${href('flashcards', 'edit', card.id)}">Edit card</a>
      </details></li>`).join('');
  el.innerHTML = `${crumbs('Mistakes Collection')}
    <header class="page-head"><h1>Mistakes Collection</h1><p>Every card you have answered incorrectly. Improving does not remove a card from your history.</p></header>
    <ul class="list">${rows || '<li class="empty">No mistakes recorded yet.</li>'}</ul>`;
}
