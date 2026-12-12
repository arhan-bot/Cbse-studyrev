// My Notes: list, editor (text, handwriting, image and diagram blocks), autosave, print to PDF.
import { listChapters, listTopics } from '../data/curriculum-store.js';
import { createNote, getNote, listNotes, updateNote, softDeleteNote, newBlock, MAX_BLOCKS } from '../data/notes.js';
import { prepareImage } from '../data/flashcards.js';
import { allSubjects } from './card-form.js';
import { mountInk } from './ink-editor.js';
import { mountDiagram, diagramToSvg } from './diagram-editor.js';
import { inkToDataUrl } from '../shell/ink-draw.js';
import { renderNoteText } from '../shell/note-text.js';
import { esc, href } from '../shell/util.js';
import { renderNotesAssistant } from './notes-assistant.js';

// The editor on screen registers its save here, so the list can wait for it before drawing.
let pendingNoteSave = null;
const BLOCK_LABELS = { text: 'Typed text', ink: 'Handwriting', image: 'Image', diagram: 'Diagram' };
const optionList = (items, selected, blank) =>
  (blank ? `<option value="">${esc(blank)}</option>` : '') +
  items.map(([v, l]) => `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(l)}</option>`).join('');
const chapterLabel = (c) => (c.label ? c.label + ' · ' : '') + c.title;

export async function renderNotes(el, section, params = []) {
  const [page, id] = params;
  if (page === 'edit') return renderEditor(el, id);
  if (page === 'ai') return renderNotesAssistant(el);
  return renderList(el);
}

// ------------------------------------------------------------------ list
async function renderList(el) {
  if (pendingNoteSave) { try { await pendingNoteSave(); } catch { /* the editor shows its own error */ } }
  const subjects = await allSubjects();
  const filter = { subjectId: '', chapterId: '' };

  async function draw() {
    const chapters = filter.subjectId ? await listChapters(filter.subjectId) : [];
    if (filter.chapterId && !chapters.some((c) => c.id === filter.chapterId)) filter.chapterId = '';
    const notes = await listNotes(filter);
    const subjectName = new Map(subjects.map((s) => [s.id, `Class ${s.classLevel} · ${s.name}`]));
    const chapterName = new Map();
    for (const sid of new Set(notes.map((n) => n.subjectId).filter(Boolean))) {
      for (const c of await listChapters(sid)) chapterName.set(c.id, chapterLabel(c));
    }
    el.innerHTML = `
      <header class="page-head"><h1>My Notes</h1><p>${notes.length} note${notes.length === 1 ? '' : 's'}</p></header>
      <div class="session-tools">
        <div class="field"><label for="nf-subject">Subject</label>
          <select id="nf-subject">${optionList(subjects.map((s) => [s.id, `Class ${s.classLevel} · ${s.name}`]), filter.subjectId, 'All subjects')}</select></div>
        <div class="field"><label for="nf-chapter">Chapter</label>
          <select id="nf-chapter" ${filter.subjectId ? '' : 'disabled'}>${optionList(chapters.map((c) => [c.id, chapterLabel(c)]), filter.chapterId, 'All chapters')}</select></div>
        <button type="button" class="btn" id="note-new">New note</button>
        <a class="btn-quiet" href="${href('notes', 'ai')}" style="text-decoration:none;display:inline-flex;align-items:center;padding:.4rem .9rem;min-height:44px;border-radius:var(--radius-sm)">Generate notes with AI</a>
      </div>
      <p class="form-error" id="note-err" role="alert"></p>
      ${notes.length ? `<ul class="list">${notes.map((n) => `
        <li class="row">
          <a class="row-main" href="${href('notes', 'edit', n.id)}">
            <span class="row-title">${esc(n.title)}</span>
            <span class="sub">${esc([subjectName.get(n.subjectId), chapterName.get(n.chapterId)].filter(Boolean).join(' · ') || 'Not linked to a subject')} · ${n.blocks.length} block${n.blocks.length === 1 ? '' : 's'} · ${new Date(n.updatedAt).toLocaleDateString()}</span>
          </a>
          <div class="row-actions"><button type="button" class="btn-small" data-del="${esc(n.id)}">Delete</button></div>
        </li>`).join('')}</ul>`
        : '<p class="empty">No notes yet. Press New note to start one with typing, handwriting, images or diagrams.</p>'}`;
    el.querySelector('#nf-subject').addEventListener('change', (e) => { filter.subjectId = e.target.value; filter.chapterId = ''; draw(); });
    el.querySelector('#nf-chapter').addEventListener('change', (e) => { filter.chapterId = e.target.value; draw(); });
    el.querySelector('#note-new').addEventListener('click', async () => {
      try {
        const n = await createNote({ subjectId: filter.subjectId, chapterId: filter.chapterId });
        location.hash = href('notes', 'edit', n.id);
      } catch (ex) { el.querySelector('#note-err').textContent = ex.message; }
    });
    el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      const n = notes.find((x) => x.id === b.dataset.del);
      if (!n || !confirm(`Delete the note "${n.title}"?`)) return;
      await softDeleteNote(n.id);
      draw();
    }));
  }
  await draw();
}

// ------------------------------------------------------------------ editor
async function renderEditor(el, id) {
  const note = id ? await getNote(id) : null;
  if (!note) {
    el.innerHTML = '<nav class="crumbs"><a href="#/notes">My Notes</a></nav><div class="card"><h2>Note not found</h2><p class="empty">This note does not exist or was deleted.</p></div>';
    return;
  }
  const subjects = await allSubjects();
  const state = { title: note.title, subjectId: note.subjectId, chapterId: note.chapterId, topicId: note.topicId, blocks: note.blocks };
  let mounts = [], timer = null, inflight = Promise.resolve(), dirty = false;
  pendingNoteSave = save;

  el.innerHTML = `
    <nav class="crumbs" aria-label="Breadcrumb"><a href="#/notes">My Notes</a><span>›</span><span id="crumb-title"></span></nav>
    <div class="note-edit">
      <div class="field"><label for="n-title">Title</label><input type="text" id="n-title" maxlength="200"></div>
      ${note.aiGenerated ? `<p class="notice">AI-made notes. ${esc(note.sourceNote || '')} You reviewed and approved them before they were saved.</p>` : ''}
      <div class="form-grid" id="n-links"></div>
      <div class="session-tools" role="toolbar" aria-label="Add to this note">
        <button type="button" class="btn-small" data-add="text">Add typed text</button>
        <button type="button" class="btn-small" data-add="ink">Add handwriting</button>
        <button type="button" class="btn-small" data-add="image">Add image</button>
        <button type="button" class="btn-small" data-add="flow">Add diagram</button>
        <button type="button" class="btn-small" data-add="mind">Add mind map</button>
      </div>
      <p class="sub" id="n-status" role="status" aria-live="polite"></p>
      <p class="form-error" id="n-err" role="alert"></p>
      <div id="n-blocks" class="note-blocks"></div>
      <div class="session-tools">
        <button type="button" class="btn" id="n-pdf">Export to PDF</button>
        <a class="btn-quiet" href="#/notes" style="text-decoration:none;display:inline-flex;align-items:center;padding:.4rem .9rem;min-height:44px;border-radius:var(--radius-sm)">Back to notes</a>
        <button type="button" class="btn-quiet" id="n-delete">Delete note</button>
      </div>
      <p class="sub">PDF uses your browser's print window: choose “Save as PDF” as the printer.</p>
    </div>`;
  const q = (s) => el.querySelector(s);
  const titleEl = q('#n-title'), statusEl = q('#n-status'), errEl = q('#n-err'), blocksEl = q('#n-blocks');
  titleEl.value = state.title;
  q('#crumb-title').textContent = state.title;
  const showStatus = (t) => { statusEl.textContent = t; };
  showStatus('Saved');

  // ---- autosave
  function scheduleSave() {
    dirty = true; showStatus('Saving…'); errEl.textContent = '';
    clearTimeout(timer); timer = setTimeout(save, 600);
  }
  // Saves run one after another, so a save in progress is never overtaken.
  function save() { clearTimeout(timer); inflight = inflight.then(doSave); return inflight; }
  async function doSave() {
    if (!dirty) return;
    dirty = false;
    try {
      await updateNote(note.id, { title: state.title, subjectId: state.subjectId, chapterId: state.chapterId, topicId: state.topicId, blocks: state.blocks });
      if (!dirty) showStatus('Saved');
    } catch (ex) { dirty = true; showStatus('Not saved'); errEl.textContent = ex.message; }
  }
  const leave = () => { window.removeEventListener('pagehide', save); document.removeEventListener('visibilitychange', onHide); destroyMounts(); save(); };
  const onHide = () => { if (document.visibilityState === 'hidden') save(); };
  window.addEventListener('hashchange', leave, { once: true });
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', onHide);

  // ---- subject / chapter / topic
  async function drawLinks() {
    const chapters = state.subjectId ? await listChapters(state.subjectId) : [];
    if (!chapters.some((c) => c.id === state.chapterId)) { state.chapterId = ''; state.topicId = ''; }
    const topics = state.chapterId ? await listTopics(state.chapterId) : [];
    if (!topics.some((t) => t.id === state.topicId)) state.topicId = '';
    q('#n-links').innerHTML = `
      <div class="field"><label for="n-subject">Subject</label><select id="n-subject">${optionList(subjects.map((s) => [s.id, `Class ${s.classLevel} · ${s.name}`]), state.subjectId, 'Not linked to a subject')}</select></div>
      <div class="field"><label for="n-chapter">Chapter</label><select id="n-chapter" ${state.subjectId ? '' : 'disabled'}>${optionList(chapters.map((c) => [c.id, chapterLabel(c)]), state.chapterId, 'No chapter')}</select></div>
      <div class="field"><label for="n-topic">Topic</label><select id="n-topic" ${state.chapterId ? '' : 'disabled'}>${optionList(topics.map((t) => [t.id, t.title]), state.topicId, 'No specific topic')}</select></div>`;
    q('#n-subject').addEventListener('change', async (e) => { state.subjectId = e.target.value; state.chapterId = ''; state.topicId = ''; await drawLinks(); scheduleSave(); });
    q('#n-chapter').addEventListener('change', async (e) => { state.chapterId = e.target.value; state.topicId = ''; await drawLinks(); scheduleSave(); });
    q('#n-topic').addEventListener('change', (e) => { state.topicId = e.target.value; scheduleSave(); });
  }
  titleEl.addEventListener('input', () => { state.title = titleEl.value; q('#crumb-title').textContent = state.title || 'Untitled note'; scheduleSave(); });

  // ---- blocks
  function destroyMounts() { for (const m of mounts) { try { m.destroy(); } catch { /* already gone */ } } mounts = []; }
  const isEmpty = (b) => (b.type === 'text' && !b.text.trim()) || (b.type === 'ink' && !b.strokes.length) || (b.type === 'image' && !b.src) || (b.type === 'diagram' && !b.nodes.length);

  function drawBlocks() {
    destroyMounts();
    blocksEl.innerHTML = '';
    if (!state.blocks.length) { blocksEl.innerHTML = '<p class="empty">This note is empty. Use the buttons above to add text, handwriting, an image or a diagram.</p>'; return; }
    state.blocks.forEach((b, i) => {
      const sec = document.createElement('section');
      sec.className = 'note-block'; sec.dataset.id = b.id;
      const label = b.type === 'diagram' ? (b.kind === 'mind' ? 'Mind map' : 'Diagram') : BLOCK_LABELS[b.type];
      sec.setAttribute('aria-label', `${label}, block ${i + 1} of ${state.blocks.length}`);
      sec.innerHTML = `<div class="note-block-head"><span class="badge">${esc(label)}</span>
        <div class="row-actions"><button type="button" class="btn-small" data-move="-1" ${i === 0 ? 'disabled' : ''} aria-label="Move block up">Up</button>
        <button type="button" class="btn-small" data-move="1" ${i === state.blocks.length - 1 ? 'disabled' : ''} aria-label="Move block down">Down</button>
        <button type="button" class="btn-small" data-remove aria-label="Delete block">Delete</button></div></div><div class="note-block-body"></div>`;
      blocksEl.appendChild(sec);
      const body = sec.querySelector('.note-block-body');
      mountBlock(b, body);
      sec.querySelectorAll('[data-move]').forEach((btn) => btn.addEventListener('click', () => {
        const j = i + Number(btn.dataset.move);
        if (j < 0 || j >= state.blocks.length) return;
        [state.blocks[i], state.blocks[j]] = [state.blocks[j], state.blocks[i]];
        drawBlocks(); scheduleSave();
      }));
      sec.querySelector('[data-remove]').addEventListener('click', () => {
        if (!isEmpty(b) && !confirm('Delete this block and everything in it?')) return;
        state.blocks.splice(i, 1); drawBlocks(); scheduleSave();
      });
    });
  }

  function mountBlock(b, body) {
    if (b.type === 'text') {
      body.innerHTML = `<div class="field"><label>Text<textarea rows="6" aria-label="Typed text"></textarea></label>
        <p class="sub"># Heading · ## Smaller heading · - bullet · 1. numbered · __underline__ · $maths$</p></div><div class="preview note-preview"></div>`;
      const ta = body.querySelector('textarea'), pv = body.querySelector('.note-preview');
      ta.value = b.text;
      const show = () => { pv.innerHTML = renderNoteText(ta.value); };
      ta.addEventListener('input', () => { b.text = ta.value; show(); scheduleSave(); });
      show();
    } else if (b.type === 'ink') {
      mounts.push(mountInk(body, b, { onChange: scheduleSave, onError: (m) => { errEl.textContent = m; } }));
    } else if (b.type === 'diagram') {
      mounts.push(mountDiagram(body, b, { onChange: scheduleSave }));
    } else if (b.type === 'image') {
      const draw = () => {
        body.innerHTML = `<div class="field"><label>Choose a picture<input type="file" accept="image/*" data-file></label></div>
          ${b.src ? `<div class="img-wrap"><img src="${b.src}" alt="${esc(b.caption || 'Picture in this note')}"></div>
          <div class="field"><label>Caption (optional)<input type="text" maxlength="200" data-cap></label></div>` : ''}`;
        body.querySelector('[data-file]').addEventListener('change', async (e) => {
          try { b.src = await prepareImage(e.target.files[0]); errEl.textContent = ''; draw(); scheduleSave(); }
          catch (ex) { errEl.textContent = ex.message; }
        });
        const cap = body.querySelector('[data-cap]');
        if (cap) { cap.value = b.caption || ''; cap.addEventListener('input', () => { b.caption = cap.value; scheduleSave(); }); }
      };
      draw();
    }
  }

  el.querySelectorAll('[data-add]').forEach((btn) => btn.addEventListener('click', () => {
    if (state.blocks.length >= MAX_BLOCKS) { errEl.textContent = `A note can hold at most ${MAX_BLOCKS} blocks. Start a second note.`; return; }
    const k = btn.dataset.add;
    const block = k === 'flow' || k === 'mind' ? newBlock('diagram', { kind: k }) : newBlock(k);
    state.blocks.push(block);
    drawBlocks(); scheduleSave();
    blocksEl.lastElementChild?.scrollIntoView({ block: 'nearest' });
    blocksEl.lastElementChild?.querySelector('textarea, input[type=file]')?.focus();
  }));

  // ---- PDF (the browser's print window)
  q('#n-pdf').addEventListener('click', async () => {
    dirty = true; await save();
    document.getElementById('print-root')?.remove();
    const root = document.createElement('div'); root.id = 'print-root';
    const subject = subjects.find((s) => s.id === state.subjectId);
    const parts = [`<h1>${esc(state.title || 'Untitled note')}</h1>`];
    if (subject) parts.push(`<p class="sub">Class ${esc(subject.classLevel)} · ${esc(subject.name)}</p>`);
    for (const b of state.blocks) {
      if (b.type === 'text') parts.push(`<div class="print-block">${renderNoteText(b.text)}</div>`);
      else if (b.type === 'ink' && b.strokes.length) parts.push(`<div class="print-block"><img src="${inkToDataUrl(b, 1)}" alt="Handwriting"></div>`);
      else if (b.type === 'image' && b.src) parts.push(`<figure class="print-block"><img src="${b.src}" alt="${esc(b.caption || '')}">${b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ''}</figure>`);
      else if (b.type === 'diagram' && b.nodes.length) parts.push(`<div class="print-block">${diagramToSvg(b)}</div>`);
    }
    root.innerHTML = parts.join('');
    document.body.appendChild(root);
    const oldTitle = document.title; document.title = state.title || 'Note';
    window.addEventListener('afterprint', () => { root.remove(); document.title = oldTitle; }, { once: true });
    window.print();
  });

  q('#n-delete').addEventListener('click', async () => {
    if (!confirm(`Delete the note "${state.title || 'Untitled note'}"?`)) return;
    clearTimeout(timer); dirty = false;
    await softDeleteNote(note.id);
    location.hash = '#/notes';
  });

  await drawLinks();
  drawBlocks();
}
