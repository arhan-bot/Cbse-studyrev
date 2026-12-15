// Answer Writing: write an answer to a bank question (typed, or photographed and read with OCR), keep every attempt,
// compare with the official answer from the source, and ask for INDICATIVE AI feedback. AI feedback is never official marking.
import { getQuestion, saveAttempt, getAttempt, attemptsFor, listAttempts, keepFeedback, Q_SOURCES, Q_TYPES } from '../data/questions.js';
import { listSubjects } from '../data/curriculum-store.js';
import { prepareImage } from '../data/flashcards.js';
import { getSetting } from '../data/settings.js';
import { createOcr, ocrFilesStatus } from '../import/ocr.js';
import { getFeedback } from '../ai/answer-ai.js';
import { renderRich } from '../shell/math.js';
import { esc, href } from '../shell/util.js';

const awCrumbs = (label) => `<nav class="fmCrumbs" aria-label="Breadcrumb"><a href="#/answers">My answers</a><span>›</span><span>${esc(label)}</span></nav>`;
const awWhen = (t) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const awLink = 'text-decoration:none;display:inline-flex;align-items:center';
const awQuestionCard = (q) => `<div class="card"><p class="q-text">${renderRich(q.text)}</p>
  <p class="sub"><span class="badge official">${esc(Q_SOURCES[q.sourceKind])}</span> <span class="badge">${esc(Q_TYPES[q.type])}</span>${q.marks ? ` <span class="badge">${q.marks} mark${q.marks === 1 ? '' : 's'}</span>` : ''} ${esc(q.sourceNote)}</p></div>`;

export async function renderAnswers(el, section, params = []) {
  const [page, id] = params;
  if (page === 'write') return awWrite(el, id);
  if (page === 'view') return awView(el, id);
  return awList(el);
}

// ------------------------------------------------------------------ history
async function awList(el) {
  const attempts = await listAttempts();
  const qs = new Map();
  for (const a of attempts) if (!qs.has(a.questionId)) qs.set(a.questionId, await getQuestion(a.questionId));
  el.innerHTML = `<header class="page-head"><h1>Answer Writing</h1><p>${attempts.length} saved answer${attempts.length === 1 ? '' : 's'}. Old answers are never overwritten.</p></header>
    <div class="session-tools"><a class="btn" href="#/questions" style="${awLink}">Choose a question in the Question Bank</a></div>
    ${attempts.length ? `<ul class="list">${attempts.map((a) => { const q = qs.get(a.questionId); return `
      <li class="row"><a class="row-main" href="${href('answers', 'view', a.id)}">
        <span class="row-title">${q ? esc(q.text.slice(0, 160)) : 'This question was deleted'}</span>
        <span class="sub">${esc(awWhen(a.createdAt))} · ${a.via === 'photo' ? 'photographed' : 'typed'}${a.feedback ? ' · AI feedback kept' : ''}</span></a></li>`; }).join('')}</ul>`
      : '<p class="empty">No answers yet. Open the Question Bank, choose a question, and press “Write answer”.</p>'}`;
}

// ------------------------------------------------------------------ write
async function awWrite(el, questionId) {
  const q = await getQuestion(questionId);
  if (!q) { el.innerHTML = `${awCrumbs('Not found')}<div class="card"><h2>Question not found</h2><p class="empty"><a href="#/questions">Back to the Question Bank</a></p></div>`; return; }
  const earlier = (await attemptsFor(q.id)).length;
  const st = { mode: 'typed', file: null, image: '', conf: null, ocrRan: false };
  el.innerHTML = `${awCrumbs('Write an answer')}
    <header class="page-head"><h1>Write your answer</h1>${earlier ? `<p>You have answered this ${earlier} time${earlier === 1 ? '' : 's'} before. This will be a new attempt.</p>` : ''}</header>
    ${awQuestionCard(q)}
    <div class="card-form">
      <div class="field"><span class="label">How will you answer?</span>
        <div class="seg" role="radiogroup" aria-label="How will you answer">
          <label><input type="radio" name="awmode" value="typed" checked><span>Type it</span></label>
          <label><input type="radio" name="awmode" value="photo"><span>Photograph it</span></label></div></div>
      <div id="aw-photo" hidden>
        <div class="field"><label for="aw-file">Photo or picture of your handwritten answer</label><input type="file" id="aw-file" accept="image/*"></div>
        <img id="aw-prev" alt="Your photographed answer" hidden style="max-width:100%;max-height:360px;border:1px solid var(--line);border-radius:var(--radius-sm)">
        <div class="session-tools"><button type="button" class="btn-small" id="aw-ocr" disabled>Read the text from my photo</button><button type="button" class="btn-quiet" id="aw-stop" hidden>Stop</button></div>
        <p class="sub" id="aw-ocr-status" role="status"></p>
        <p class="notice">Reading handwriting is often wrong. Compare every line with your photo and correct the text below.</p>
      </div>
      <div class="field"><label for="aw-text" id="aw-text-label">Your answer</label><textarea id="aw-text" rows="12" maxlength="6000"></textarea></div>
      <label class="check" id="aw-checkwrap" hidden><input type="checkbox" id="aw-checked"> I have checked the text against my photo</label>
      <p class="form-error" id="aw-err" role="alert"></p>
      <div class="session-tools"><button type="button" class="btn" id="aw-save">Save my answer</button><a class="btn-quiet" href="#/questions" style="${awLink};padding:.4rem .9rem;min-height:44px;border-radius:var(--radius-sm)">Cancel</a></div>
    </div>`;
  const $ = (s) => el.querySelector(s), err = (m) => { $('#aw-err').textContent = m || ''; };
  let ocr = null;
  const refresh = () => { const photo = st.mode === 'photo'; $('#aw-photo').hidden = !photo; $('#aw-checkwrap').hidden = !(photo && st.image && $('#aw-text').value.trim()); $('#aw-text-label').textContent = photo ? 'Text read from your photo (correct it)' : 'Your answer'; };
  el.querySelectorAll('input[name=awmode]').forEach((r) => r.addEventListener('change', () => { st.mode = r.value; refresh(); }));
  $('#aw-text').addEventListener('input', refresh);
  $('#aw-file').addEventListener('change', async (e) => {
    err(''); const file = e.target.files[0]; st.file = null; st.image = ''; $('#aw-prev').hidden = true; $('#aw-ocr').disabled = true; if (!file) { refresh(); return; }
    try { st.image = await prepareImage(file, 1600, 0.85); st.file = file; $('#aw-prev').src = st.image; $('#aw-prev').hidden = false; $('#aw-ocr').disabled = false; }
    catch (ex) { err(ex.message); }
    refresh();
  });
  $('#aw-stop').addEventListener('click', () => ocr?.stop());
  $('#aw-ocr').addEventListener('click', async () => {
    err(''); if (!st.file) return;
    if ($('#aw-text').value.trim() && !confirm('Replace the text below with the text read from the photo?')) return;
    const status = $('#aw-ocr-status'); $('#aw-ocr').disabled = true; $('#aw-stop').hidden = false;
    try {
      status.textContent = 'Checking the OCR files…';
      const files = await ocrFilesStatus();
      if (!files.ok) throw new Error(`The OCR files are missing from the website: ${files.missing.join(', ')}. You can still type your answer.`);
      status.textContent = 'Starting the reader…';
      ocr = await createOcr((m) => { status.textContent = m.status === 'recognizing text' ? `Reading… ${Math.round((m.progress || 0) * 100)}%` : 'Starting the reader…'; });
      const r = await ocr.read(st.file);
      $('#aw-text').value = r.text.trim(); st.conf = Math.round(r.confidence); st.ocrRan = true;
      status.textContent = r.text.trim() ? `Done. The reader was ${st.conf}% sure${st.conf < 60 ? ', which is low. Check every line.' : '. Still check every line.'}` : 'No text could be read from this photo. Type your answer, or try a straighter, brighter photo.';
    } catch (ex) { status.textContent = ''; err(`The photo could not be read: ${ex.message}`); }
    finally { try { await ocr?.stop(); } catch { /* ignore */ } ocr = null; $('#aw-ocr').disabled = !st.file; $('#aw-stop').hidden = true; refresh(); }
  });
  $('#aw-save').addEventListener('click', async () => {
    err(''); const text = $('#aw-text').value.trim(), photo = st.mode === 'photo' && st.image;
    if (photo && text && !$('#aw-checked').checked) { err('Tick the box to say you checked the text against your photo.'); return; }
    if (!text && !photo) { err('Write your answer first.'); return; }
    try { const a = await saveAttempt({ questionId: q.id, text, via: photo ? 'photo' : 'typed', image: photo ? st.image : '', ocrConfidence: photo && st.ocrRan ? st.conf : null }); location.hash = href('answers', 'view', a.id); }
    catch (ex) { err(ex.message); }
  });
}

// ------------------------------------------------------------------ one attempt: compare and get feedback
async function awView(el, attemptId) {
  const a = await getAttempt(attemptId);
  const q = a && await getQuestion(a.questionId);
  if (!a) { el.innerHTML = `${awCrumbs('Not found')}<div class="card"><h2>Answer not found</h2></div>`; return; }
  const subject = q && [...await listSubjects('11'), ...await listSubjects('12')].find((s) => s.id === q.subjectId);
  const others = q ? (await attemptsFor(q.id)).filter((x) => x.id !== a.id) : [];
  let fb = a.feedback, fresh = null, run = null;
  el.innerHTML = `${awCrumbs('Your answer')}
    <header class="page-head"><h1>Your answer</h1><p>${esc(awWhen(a.createdAt))} · ${a.via === 'photo' ? 'photographed' : 'typed'}</p></header>
    ${q ? awQuestionCard(q) : '<div class="card"><p class="empty">The question was deleted. Your answer is kept.</p></div>'}
    <section class="card"><h2>What you wrote</h2>
      ${a.image ? `<img src="${esc(a.image)}" alt="Your photographed answer" style="max-width:100%;max-height:420px;border:1px solid var(--line);border-radius:var(--radius-sm)">` : ''}
      ${a.text ? `<p>${renderRich(a.text)}</p>` : '<p class="empty">No typed text was saved with this photo.</p>'}
      ${a.ocrConfidence !== null && a.ocrConfidence !== undefined ? `<p class="sub">Text read from the photo (the reader was ${a.ocrConfidence}% sure) and checked by you.</p>` : ''}</section>
    ${q ? (q.officialAnswer ? `<section class="card official-box"><h2>Official answer from your source</h2><p class="sub">${esc(Q_SOURCES[q.sourceKind])} · ${esc(q.sourceNote)}</p><p>${renderRich(q.officialAnswer)}</p></section>`
      : '<section class="card official-box"><h2>Official answer</h2><p class="empty">No official answer was saved with this question, so there is nothing official to compare with. You can add one from the question’s Edit page if your source has it.</p></section>') : ''}
    <section class="card ai-feedback" id="aw-ai"><h2>Indicative AI feedback <span class="badge warn">Indicative, not official marking</span></h2>
      <div id="aw-fb"></div>
      <p class="form-error" id="aw-err" role="alert"></p>
      <div class="session-tools"><button type="button" class="btn-small" id="aw-get" ${q && a.text ? '' : 'disabled'}>Get indicative AI feedback</button><button type="button" class="btn-quiet" id="aw-cancel" hidden>Cancel</button></div>
      <p class="sub" id="aw-status" role="status"></p>
      ${a.text ? '' : '<p class="sub">AI feedback needs typed text. Photographed answers need their text corrected first, so write it in a new attempt.</p>'}
    </section>
    <div class="session-tools">${q ? `<a class="btn" href="${href('answers', 'write', q.id)}" style="${awLink}">Write another attempt</a>` : ''}<a class="btn-quiet" href="#/answers" style="${awLink};padding:.4rem .9rem;min-height:44px;border-radius:var(--radius-sm)">All my answers</a></div>
    ${others.length ? `<h2 class="part-head">Other attempts at this question</h2><ul class="list">${others.map((x) => `<li class="row"><a class="row-main" href="${href('answers', 'view', x.id)}"><span class="row-title">${esc(awWhen(x.createdAt))}</span><span class="sub">${x.via === 'photo' ? 'photographed' : 'typed'}${x.feedback ? ' · AI feedback kept' : ''}</span></a></li>`).join('')}</ul>` : ''}`;
  const $ = (s) => el.querySelector(s);
  const list = (title, items) => (items.length ? `<p><strong>${title}</strong></p><ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
  function showFb(f, kept) {
    $('#aw-fb').innerHTML = !f ? '<p class="sub">Not asked for yet. The AI only advises; it does not mark your work officially.</p>' : `
      ${f.outOf ? `<p class="ai-mark">Suggested mark: <strong>${f.mark} / ${f.outOf}</strong> <span class="sub">(indicative)</span></p>` : '<p class="sub">No mark is suggested because this question has no marks saved.</p>'}
      ${list('Points you covered', f.covered)}${list('Points to add or fix', f.missed)}
      ${f.comment ? `<p>${esc(f.comment)}</p>` : ''}
      ${f.hadOfficial ? '' : '<p class="notice">No official answer was saved, so this was judged only against the question.</p>'}
      <p class="sub">Made by ${esc(f.provider || 'the AI')}. The AI can be wrong. Your textbook or teacher decides.${kept ? ' This feedback is kept with this attempt.' : ''}</p>
      ${kept ? '' : '<div class="session-tools"><button type="button" class="btn-small" id="aw-keep">Keep this feedback with my attempt</button></div>'}`;
    $('#aw-keep')?.addEventListener('click', async () => {
      try { await keepFeedback(a.id, fresh); a.feedback = fresh; fb = fresh; showFb(fb, true); } catch (ex) { $('#aw-err').textContent = `Could not keep it: ${ex.message}`; }
    });
  }
  showFb(fb, !!fb);
  $('#aw-cancel').addEventListener('click', () => run?.abort());
  window.addEventListener('hashchange', () => run?.abort(), { once: true });
  $('#aw-get').addEventListener('click', async () => {
    $('#aw-err').textContent = '';
    if (fb && !confirm('You already kept feedback for this attempt. Ask again? The new feedback only replaces it if you keep it.')) return;
    const ctl = new AbortController(); run = ctl; $('#aw-get').disabled = true; $('#aw-cancel').hidden = false; $('#aw-status').textContent = 'Asking the free AI…';
    try {
      const r = await getFeedback({ question: q.text, officialAnswer: q.officialAnswer, answer: a.text, marks: q.marks, classLevel: subject?.classLevel, subjectName: subject?.name, preference: getSetting('aiProvider') || 'auto', signal: ctl.signal });
      fresh = r; showFb(r, false);
    } catch (ex) { $('#aw-err').textContent = ex.code === 'cancelled' ? 'Cancelled.' : `Feedback could not be made: ${ex.message}`; }
    finally { run = null; $('#aw-status').textContent = ''; $('#aw-cancel').hidden = true; $('#aw-get').disabled = false; }
  });
}
