// AI Notes Assistant: pick a source, a chapter and a note style (always by hand), generate, review, rate, then save as a new note.
// Nothing is saved until the student approves it.
import { listChapters } from '../data/curriculum-store.js';
import { createNote, newBlock, listNotes } from '../data/notes.js';
import { listImports, getExtract } from '../data/imports.js';
import { saveFeedback, learnedFor } from '../data/note-feedback.js';
import { getSetting } from '../data/settings.js';
import { newId } from '../data/db.js';
import { NOTE_STYLES, generateNotes, MAX_SOURCE_CHARS } from '../ai/notes-ai.js';
import { allSubjects } from './card-form.js';
import { mountPicker } from './formulas.js';
import { diagramToSvg } from './diagram-editor.js';
import { renderNoteText } from '../shell/note-text.js';
import { esc } from '../shell/util.js';

const naOpts = (items, selected, blank) =>
  (blank ? `<option value="">${esc(blank)}</option>` : '') + items.map(([v, l]) => `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(l)}</option>`).join('');
const noteTextOf = (n) => n.blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n\n');

export async function renderNotesAssistant(el) {
  const subjects = await allSubjects();
  const [notes, imports] = await Promise.all([listNotes(), listImports()]);
  const state = { kind: 'file', fileId: '', sectionId: '', noteId: '', style: '', subjectId: subjects[0]?.id || '', chapterId: '', topicId: '' };
  let extract = null, run = null, result = null;

  el.innerHTML = `<nav class="crumbs" aria-label="Breadcrumb"><a href="#/notes">My Notes</a><span>›</span><span>Generate notes with AI</span></nav>
    <div class="card-form">
      <p class="sub">The AI writes notes using only the text of the source you choose. It can still make mistakes, so you review and edit before anything is saved. It uses free online services with limits, so it needs internet.</p>
      <div class="field"><span class="label">Source</span>
        <div class="seg" role="radiogroup" aria-label="Source">
          <label><input type="radio" name="nsrc" value="file" checked><span>Imported file section</span></label>
          <label><input type="radio" name="nsrc" value="note"><span>One of my notes</span></label></div></div>
      <div id="src-wrap" class="form-grid"></div>
      <p class="sub">These notes belong to:</p>
      <div class="form-grid" id="picker"></div>
      <div class="field"><span class="label">Note style (you choose each time)</span>
        <div class="style-cards" role="radiogroup" aria-label="Note style">${Object.entries(NOTE_STYLES).map(([k, s]) => `
          <label class="style-card"><input type="radio" name="nstyle" value="${k}"><span><strong>${esc(s.label)}</strong><ul>${s.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></span></label>`).join('')}
        </div><p class="sub" id="learned"></p></div>
      <p class="form-error" id="na-err" role="alert"></p>
      <div class="session-tools"><button type="button" class="btn" id="na-go" disabled>Generate notes</button><button type="button" class="btn-quiet" id="na-cancel" hidden>Cancel</button></div>
      <p class="sub" id="na-status" role="status" aria-live="polite"></p>
      <div id="na-result"></div>
    </div>`;
  const q = (s) => el.querySelector(s);
  const err = (m) => { q('#na-err').textContent = m || ''; };

  // ---- source pickers
  function sourceText() {
    if (state.kind === 'note') { const n = notes.find((x) => x.id === state.noteId); return n ? { title: n.title, text: noteTextOf(n) } : null; }
    const imp = imports.find((i) => i.id === state.fileId), sec = extract?.sections.find((s) => s.id === state.sectionId);
    return imp && sec ? { title: `${imp.name} › ${sec.title}`, text: sec.text } : null;
  }
  function ready() { q('#na-go').disabled = !(state.style && state.chapterId && sourceText()?.text?.trim()) || !!run; }
  function drawSource() {
    const w = q('#src-wrap');
    if (state.kind === 'note') {
      w.innerHTML = `<div class="field"><label for="na-note">Which note</label><select id="na-note">${naOpts(notes.map((n) => [n.id, n.title]), state.noteId, 'Choose a note')}</select></div>`;
      q('#na-note').addEventListener('change', async (e) => {
        state.noteId = e.target.value; const n = notes.find((x) => x.id === state.noteId);
        if (n?.subjectId) { Object.assign(state, { subjectId: n.subjectId, chapterId: n.chapterId, topicId: n.topicId }); await mountPicker(q('#picker'), state, ready); }
        ready();
      });
    } else {
      const secs = (extract?.sections || []).filter((s) => s.include && String(s.text).trim());
      w.innerHTML = `<div class="field"><label for="na-file">Which file</label><select id="na-file">${naOpts(imports.map((i) => [i.id, i.name]), state.fileId, 'Choose a file')}</select></div>
        <div class="field"><label for="na-sec">Which section</label><select id="na-sec" ${secs.length ? '' : 'disabled'}>${naOpts(secs.map((s) => [s.id, `${s.title} (${s.text.length} characters)`]), state.sectionId, 'Choose a section')}</select></div>`;
      q('#na-file').addEventListener('change', async (e) => {
        state.fileId = e.target.value; state.sectionId = ''; extract = null;
        const imp = imports.find((i) => i.id === state.fileId); if (imp) extract = await getExtract(imp.extractId);
        drawSource(); ready();
      });
      q('#na-sec').addEventListener('change', async (e) => {
        state.sectionId = e.target.value; const sec = extract?.sections.find((s) => s.id === state.sectionId);
        if (sec?.subjectId && sec?.chapterId) { Object.assign(state, { subjectId: sec.subjectId, chapterId: sec.chapterId, topicId: sec.topicId || '' }); await mountPicker(q('#picker'), state, ready); }
        ready();
      });
    }
  }
  el.querySelectorAll('input[name=nsrc]').forEach((r) => r.addEventListener('change', () => { state.kind = r.value; drawSource(); ready(); }));
  el.querySelectorAll('input[name=nstyle]').forEach((r) => r.addEventListener('change', async () => {
    state.style = r.value; const l = await learnedFor(state.style);
    q('#learned').textContent = l.up + l.down ? `Your ratings for ${NOTE_STYLES[state.style].label}: ${l.up} helpful, ${l.down} not helpful. They guide the next notes in this style.` : '';
    ready();
  }));
  drawSource();
  await mountPicker(q('#picker'), state, ready);

  // ---- generate
  q('#na-cancel').addEventListener('click', () => run?.abort());
  window.addEventListener('hashchange', () => run?.abort(), { once: true });
  q('#na-go').addEventListener('click', async () => {
    err(''); q('#na-result').innerHTML = ''; result = null;
    const src = sourceText();
    if (!state.style) { err('Choose a note style first.'); return; }
    if (!state.chapterId) { err('Choose the subject and chapter these notes belong to.'); return; }
    if (!src?.text.trim()) { err('The chosen source has no text.'); return; }
    const subject = subjects.find((s) => s.id === state.subjectId);
    const chapter = (await listChapters(state.subjectId)).find((c) => c.id === state.chapterId);
    const ctl = new AbortController(); run = ctl; q('#na-go').disabled = true; q('#na-cancel').hidden = false;
    q('#na-status').textContent = 'Writing your notes with free AI…';
    try {
      const r = await generateNotes({
        style: state.style, source: src, classLevel: subject?.classLevel, subjectName: subject?.name, chapterTitle: chapter?.title || '',
        learned: await learnedFor(state.style), preference: getSetting('aiProvider') || 'auto', signal: ctl.signal,
        onProgress: ({ part, parts }) => { q('#na-status').textContent = parts > 1 ? `Writing part ${part} of ${parts}…` : 'Writing your notes with free AI…'; },
      });
      result = { ...r, gid: newId(), style: state.style, sourceTitle: src.title, rating: '', includeDiagram: !!r.diagram };
      q('#na-status').textContent = '';
      drawResult();
    } catch (e) {
      q('#na-status').textContent = '';
      err(e.code === 'cancelled' ? 'Cancelled.' : `The notes could not be made: ${e.message}`);
    } finally { run = null; q('#na-cancel').hidden = true; ready(); }
  });

  // ---- review, rate, save
  function drawResult() {
    const label = NOTE_STYLES[result.style].label;
    q('#na-result').innerHTML = `
      <h2 class="part-head">Review your notes</h2>
      <p class="notice">Made by ${esc(result.provider)} in the ${esc(label)} style from your source. Check it against your textbook before relying on it. Nothing is saved yet.</p>
      ${result.truncated ? `<p class="notice">The source was long, so only the first ${MAX_SOURCE_CHARS.toLocaleString()} characters were used. Choose a smaller section for the rest.</p>` : ''}
      <div class="field"><label for="r-title">Title</label><input type="text" id="r-title" maxlength="200"></div>
      <div class="field"><label for="r-text">Notes (you can edit them)</label><textarea id="r-text" rows="14"></textarea>
        <p class="sub"># Heading · ## Smaller heading · - bullet · 1. numbered · __keyword__ · $formula$</p></div>
      <div class="preview note-preview" id="r-prev"></div>
      ${result.diagram ? `<label class="check"><input type="checkbox" id="r-dia" checked> Include the suggested ${result.diagram.kind === 'mind' ? 'mind map' : 'diagram'} (you can edit it in the note)</label>
        <div class="diagram-wrap" id="r-dia-prev">${diagramToSvg({ ...result.diagram, nodes: result.diagram.nodes.map((n) => ({ ...n })) })}</div>` : ''}
      <div class="field"><span class="label">Was this helpful?</span>
        <div class="session-tools"><button type="button" class="btn-small" id="r-up" aria-pressed="false">Helpful</button><button type="button" class="btn-small" id="r-down" aria-pressed="false">Not helpful</button></div>
        <label for="r-comment">Optional: what was good or bad?</label><input type="text" id="r-comment" maxlength="200">
        <p class="sub" id="r-rated" role="status"></p></div>
      <p class="form-error" id="r-err" role="alert"></p>
      <div class="session-tools"><button type="button" class="btn" id="r-save">Save as a new note</button><button type="button" class="btn-quiet" id="r-discard">Discard</button></div>`;
    q('#r-title').value = result.title; q('#r-text').value = result.text;
    const prev = () => { q('#r-prev').innerHTML = renderNoteText(q('#r-text').value); };
    q('#r-text').addEventListener('input', prev); prev();
    q('#r-dia')?.addEventListener('change', (e) => { result.includeDiagram = e.target.checked; q('#r-dia-prev').hidden = !e.target.checked; });
    async function rate(r) {
      result.rating = r;
      q('#r-up').setAttribute('aria-pressed', String(r === 'up')); q('#r-down').setAttribute('aria-pressed', String(r === 'down'));
      try {
        await saveFeedback({ generationId: result.gid, style: result.style, rating: r, comment: q('#r-comment').value, excerpt: q('#r-text').value, subjectId: state.subjectId, chapterId: state.chapterId });
        q('#r-rated').textContent = 'Thanks. Your rating is kept on this device and guides later notes in this style.';
      } catch (e) { q('#r-rated').textContent = `Your rating could not be saved: ${e.message}`; }
    }
    q('#r-up').addEventListener('click', () => rate('up'));
    q('#r-down').addEventListener('click', () => rate('down'));
    q('#r-comment').addEventListener('change', () => { if (result.rating) rate(result.rating); });
    q('#r-discard').addEventListener('click', () => { if (confirm('Discard these notes? Nothing has been saved.')) { result = null; q('#na-result').innerHTML = ''; } });
    q('#r-save').addEventListener('click', async () => {
      const text = q('#r-text').value.trim();
      if (!text) { q('#r-err').textContent = 'The notes are empty.'; return; }
      const blocks = [newBlock('text', { text })];
      if (result.diagram && result.includeDiagram) {
        const d = result.diagram;
        blocks.push(newBlock('diagram', { kind: d.kind, width: d.width, height: d.height, nodes: d.nodes.map((n) => ({ ...n })), edges: d.edges.map((e) => ({ ...e })) }));
      }
      try {
        const n = await createNote({ title: q('#r-title').value, subjectId: state.subjectId, chapterId: state.chapterId, topicId: state.topicId, blocks, aiGenerated: true, sourceNote: `AI notes (${label}) from ${result.sourceTitle}`.slice(0, 300) });
        location.hash = `#/notes/edit/${n.id}`;
      } catch (e) { q('#r-err').textContent = e.message; }
    });
  }
}
