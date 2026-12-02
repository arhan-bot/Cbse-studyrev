import { listChapters } from '../data/curriculum-store.js';
import { buildSession, boxCounts, recordAttempt, retireCard, getCard, FORMATS } from '../data/flashcards.js';
import { baseAllocation, allocate, shuffle } from '../data/leitner.js';
import { renderRich } from '../shell/math.js';
import { esc, href } from '../shell/util.js';
import { allSubjects, mountCardForm } from './card-form.js';
import { newId } from '../data/db.js';

const LENGTHS = [5, 10, 15, 20, 25];
let setup = { length: 10, custom: '', mode: 'self', subjectId: '', chapterId: '' };
let session = null;

// Route entry. An unfinished session is resumed; a finished one starts fresh at the setup screen.
export async function renderRevise(el) {
  if (session && session.index >= session.cards.length) session = null;
  return show(el);
}

// In-page redraw (never resets the session).
async function show(el) {
  if (session && session.index < session.cards.length) return drawCard(el);
  if (session) return drawSummary(el);
  return drawSetup(el);
}

// ------------------------------------------------------------------ setup
async function drawSetup(el, notice = '') {
  const subjects = await allSubjects();
  const chapters = setup.subjectId ? await listChapters(setup.subjectId) : [];
  const filter = { subjectId: setup.subjectId || undefined, chapterId: setup.chapterId || undefined };
  const counts = await boxCounts(filter);
  const usable = counts[1] + counts[2] + counts[3];

  const n = setup.custom !== '' ? Number(setup.custom) : setup.length;
  const validN = Number.isInteger(n) && n >= 1;
  const plan = validN ? allocate(n, counts) : null;
  const planned = plan ? plan[1] + plan[2] + plan[3] : 0;

  el.innerHTML = `
    <nav class="crumbs" aria-label="Breadcrumb"><a href="#/flashcards">Flashcards</a><span>›</span><span>Revise</span></nav>
    <header class="page-head"><h1>Revise</h1><p>Cards are picked from all three boxes, then shuffled.</p></header>
    ${notice ? `<p class="notice" role="alert">${esc(notice)}</p>` : ''}
    <div class="settings-group">
      <div class="field"><span class="label">Number of questions</span>
        <div class="seg" role="radiogroup" aria-label="Number of questions">
          ${LENGTHS.map((l) => `<label><input type="radio" name="len" value="${l}" ${setup.custom === '' && setup.length === l ? 'checked' : ''}><span>${l}</span></label>`).join('')}
        </div>
        <div class="range-row"><label for="custom-n">Custom</label>
          <input id="custom-n" type="number" min="1" step="1" inputmode="numeric" value="${esc(setup.custom)}" placeholder="e.g. 12" style="max-width:8rem;min-height:44px;font:inherit;padding:.3rem .6rem"></div>
      </div>
      <div class="field"><span class="label">Revision method</span>
        <div class="seg" role="radiogroup" aria-label="Revision method">
          <label><input type="radio" name="mode" value="self" ${setup.mode === 'self' ? 'checked' : ''}><span>Self-assessment</span></label>
          <label><input type="radio" name="mode" value="written" ${setup.mode === 'written' ? 'checked' : ''}><span>Written answer</span></label>
        </div></div>
      <div class="form-grid">
        <div class="field"><label for="s-subject">Subject</label>
          <select id="s-subject"><option value="">All subjects</option>${subjects.map((s) => `<option value="${esc(s.id)}" ${s.id === setup.subjectId ? 'selected' : ''}>Class ${esc(s.classLevel)} · ${esc(s.name)}</option>`).join('')}</select></div>
        <div class="field"><label for="s-chapter">Chapter</label>
          <select id="s-chapter" ${setup.subjectId ? '' : 'disabled'}><option value="">All chapters</option>${chapters.map((c) => `<option value="${esc(c.id)}" ${c.id === setup.chapterId ? 'selected' : ''}>${esc((c.label ? c.label + ' · ' : '') + c.title)}</option>`).join('')}</select></div>
      </div>
      <div class="card">
        <h2>This session</h2>
        <div class="boxes">
          ${[1, 2, 3].map((b) => `<div class="box b${b}"><p class="big">${plan ? plan[b] : 0}</p><p class="sub">Box ${b} · ${counts[b]} available</p></div>`).join('')}
        </div>
        <p class="sub">${!validN ? 'Enter a whole number of 1 or more.' : usable === 0 ? 'No active cards match. Add cards in the library.' : planned < n ? `Only ${planned} cards are available, so the session will have ${planned} questions. Cards are never repeated.` : `${planned} questions.`}</p>
      </div>
      <p class="form-error" role="alert">${counts.invalid ? esc(counts.invalid + ' card(s) have a damaged box value and will be left out. See the library.') : ''}</p>
      <div><button type="button" class="btn" id="start" ${planned === 0 ? 'disabled' : ''}>Start revision</button></div>
    </div>`;

  el.querySelectorAll('input[name="len"]').forEach((r) => r.addEventListener('change', () => { setup.length = Number(r.value); setup.custom = ''; drawSetup(el); }));
  el.querySelector('#custom-n').addEventListener('change', (e) => { setup.custom = e.target.value.trim(); drawSetup(el); });
  el.querySelectorAll('input[name="mode"]').forEach((r) => r.addEventListener('change', () => { setup.mode = r.value; }));
  el.querySelector('#s-subject').addEventListener('change', (e) => { setup.subjectId = e.target.value; setup.chapterId = ''; drawSetup(el); });
  el.querySelector('#s-chapter').addEventListener('change', (e) => { setup.chapterId = e.target.value; drawSetup(el); });
  el.querySelector('#start').addEventListener('click', async () => {
    try {
      const built = await buildSession(n, filter);
      if (!built.cards.length) return drawSetup(el, 'No cards to revise.');
      session = { id: newId(), mode: setup.mode, cards: built.cards, index: 0, phase: 'question', typed: '', log: [], skipped: built.skipped.length };
      drawCard(el);
    } catch (e) { drawSetup(el, e.message); }
  });
}

// ------------------------------------------------------------------ one card
function cardBody(card) {
  return `<div class="flash" data-format="${esc(card.format)}">
    <span class="badge">${esc(FORMATS[card.format])}</span>
    <div class="flash-q">${renderRich(card.question)}</div>
    ${card.image ? `<img class="flash-img" src="${card.image}" alt="Image for this question">` : ''}
  </div>`;
}

async function drawCard(el) {
  const s = session;
  const card = s.cards[s.index];
  const total = s.cards.length;
  const answerBlock = (label, html) => `<div class="flash-a"><h3>${label}</h3><div>${html}</div></div>`;

  let body = cardBody(card);
  if (s.phase === 'question') {
    body += s.mode === 'written'
      ? `<div class="field"><label for="typed">Your answer</label><textarea id="typed" rows="5">${esc(s.typed)}</textarea></div><button type="button" class="btn" id="reveal">Show expected answer</button>`
      : '<button type="button" class="btn" id="reveal">Show answer</button>';
  } else if (s.phase === 'revealed') {
    if (s.mode === 'written') body += answerBlock('Your answer', s.typed.trim() ? esc(s.typed).replace(/\n/g, '<br>') : '<em>You did not type an answer.</em>');
    body += answerBlock(s.mode === 'written' ? 'Expected answer' : 'Answer', renderRich(card.answer));
    body += `<p class="sub">Compare in your own words. Different wording can still be correct.</p>
      <div class="rate"><button type="button" class="btn" id="right">I was correct</button><button type="button" class="btn-quiet" id="wrong">I was incorrect</button></div>`;
  } else if (s.phase === 'feedback') {
    const r = s.last;
    body += r.correct
      ? `<p class="result ok" role="status">Correct. Box ${r.boxBefore} → Box ${r.boxAfter}.</p>`
      : `<p class="result bad" role="status">Marked incorrect. Box ${r.boxBefore} → Box ${r.boxAfter}. Added to your Mistakes Collection.</p>
         ${answerBlock('Correct answer', renderRich(card.answer))}
         ${answerBlock('Explanation', card.explanation ? renderRich(card.explanation) : '<em>No explanation saved for this card.</em>')}
         ${answerBlock('Hint', card.hint ? renderRich(card.hint) : '<em>No hint saved for this card. Use Edit card to add one.</em>')}`;
    body += `<button type="button" class="btn" id="next">${s.index + 1 === total ? 'Finish' : 'Next card'}</button>`;
  }

  el.innerHTML = `
    <nav class="crumbs" aria-label="Breadcrumb"><a href="#/flashcards">Flashcards</a><span>›</span><span>Revise</span></nav>
    <div class="session-head">
      <p><strong>Card ${s.index + 1} of ${total}</strong> · Box ${card.box}</p>
      <div class="meter" role="progressbar" aria-label="Session progress" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${s.index}"><span style="width:${(s.index / total) * 100}%"></span></div>
    </div>
    ${s.skipped ? `<p class="notice">${s.skipped} card(s) with a damaged box value were left out of this session.</p>` : ''}
    <section class="card flash-card" aria-label="Flashcard">${body}</section>
    <div class="session-tools">
      <button type="button" class="btn-small" id="shuffle">Shuffle remaining</button>
      <button type="button" class="btn-small" id="edit">Edit card</button>
      <button type="button" class="btn-small" id="retire">Retire card</button>
      <button type="button" class="btn-small" id="end">End session</button>
    </div>
    <dialog id="edit-dialog" class="sheet wide" aria-label="Edit card"><div class="sheet-head"><h2>Edit card</h2><button type="button" class="btn-quiet" id="edit-close">Done</button></div><div id="edit-host"></div></dialog>`;

  const q = (id) => el.querySelector(id);
  q('#typed')?.addEventListener('input', (e) => { s.typed = e.target.value; });
  q('#reveal')?.addEventListener('click', () => { s.phase = 'revealed'; drawCard(el); });
  const answer = (correct) => async () => {
    q('#right')?.setAttribute('disabled', ''); q('#wrong')?.setAttribute('disabled', '');
    try {
      const r = await recordAttempt(card.id, correct, { mode: s.mode, typedAnswer: s.typed, sessionId: s.id });
      s.last = { correct, boxBefore: r.boxBefore, boxAfter: r.boxAfter };
      s.log.push(s.last);
      s.cards[s.index] = r.card; // carry the updated card (new box) forward
      s.phase = 'feedback';
      drawCard(el);
    } catch (e) { alert(e.message); }
  };
  q('#right')?.addEventListener('click', answer(true));
  q('#wrong')?.addEventListener('click', answer(false));
  q('#next')?.addEventListener('click', () => { s.index += 1; s.phase = 'question'; s.typed = ''; s.last = null; show(el); });

  q('#shuffle').addEventListener('click', () => {
    const rest = shuffle(s.cards.slice(s.index + (s.phase === 'feedback' ? 1 : 1)));
    s.cards = [...s.cards.slice(0, s.index + 1), ...rest];
    drawCard(el);
  });
  q('#end').addEventListener('click', () => { s.index = s.cards.length; show(el); });
  q('#retire').addEventListener('click', async () => {
    if (!confirm('Retire this card? It stays saved with its history and leaves revision until you restore it.')) return;
    await retireCard(card.id);
    s.cards.splice(s.index, 1);
    s.phase = 'question'; s.typed = '';
    show(el);
  });
  q('#edit').addEventListener('click', async () => {
    const dlg = q('#edit-dialog');
    const fresh = await getCard(card.id);
    await mountCardForm(q('#edit-host'), { card: fresh, onSaved: (saved) => { s.cards[s.index] = { ...s.cards[s.index], ...saved, box: s.cards[s.index].box }; } });
    dlg.showModal();
    q('#edit-close').onclick = () => { dlg.close(); drawCard(el); };
  });
}

// ------------------------------------------------------------------ summary
function drawSummary(el) {
  const s = session;
  const done = s.log.length;
  const right = s.log.filter((x) => x.correct).length;
  const up = s.log.filter((x) => x.boxAfter > x.boxBefore).length;
  const down = s.log.filter((x) => x.boxAfter < x.boxBefore).length;
  el.innerHTML = `
    <nav class="crumbs" aria-label="Breadcrumb"><a href="#/flashcards">Flashcards</a><span>›</span><span>Revise</span></nav>
    <header class="page-head"><h1>Session complete</h1></header>
    <div class="card">
      <p class="big">${right} of ${done} correct</p>
      <p class="sub">${done - right} incorrect · ${up} moved up a box · ${down} moved down a box</p>
      ${done === 0 ? '<p class="empty">No cards were answered in this session.</p>' : ''}
    </div>
    <div class="session-tools">
      <button type="button" class="btn" id="again">New session</button>
      <a class="btn-quiet" style="text-decoration:none;display:inline-flex;align-items:center" href="${href('flashcards', 'mistakes')}">Mistakes Collection</a>
    </div>`;
  el.querySelector('#again').addEventListener('click', () => { session = null; drawSetup(el); });
}
