import { getSetting } from '../data/settings.js';
import {
  listSubjects, getSubject, getChapter, listChapters, listTopics, topicCountsByChapter,
  addCustomChapter, addCustomTopic, renameCustom, softDeleteCustom,
} from '../data/curriculum-store.js';
import { esc, href } from '../shell/util.js';

const badge = (rec) => rec.source === 'custom' ? '<span class="badge">Custom</span>' : '<span class="badge official">Official</span>';

function actions(rec, kind) {
  if (rec.source !== 'custom') return '';
  const name = esc(rec.title || rec.name);
  return `<span class="row-actions">
    <button type="button" class="btn-small" data-rename="${esc(rec.id)}" aria-label="Rename ${name}">Rename</button>
    <button type="button" class="btn-small" data-delete="${esc(rec.id)}" aria-label="Delete ${name}">Delete</button></span>`;
}

export async function renderChapters(el, section, params = []) {
  const [subjectIdValue, chapterIdValue] = params;
  if (chapterIdValue) return renderTopics(el, subjectIdValue, chapterIdValue);
  if (subjectIdValue) return renderSubjectChapters(el, subjectIdValue);
  return renderOverview(el);
}

// All chapters of every subject in the selected class.
async function renderOverview(el) {
  const cls = getSetting('classLevel');
  if (!cls) {
    el.innerHTML = `<header class="page-head"><h1>My Chapters</h1><p>Choose your class first.</p></header>
      <a class="btn" href="#/subjects" style="display:inline-block;text-decoration:none;line-height:28px">Go to My Subjects</a>`;
    return;
  }
  const subjects = await listSubjects(cls);
  const blocks = [];
  for (const s of subjects) {
    const chapters = await listChapters(s.id);
    const items = chapters.map((c) => `<li><a class="row" href="${href('chapters', s.id, c.id)}"><span class="row-main plain"><span class="row-title">${c.label ? esc(c.label) + ' · ' : ''}${esc(c.title)}</span></span></a></li>`).join('');
    blocks.push(`<section class="card" style="margin-bottom:1rem"><h2><a href="${href('chapters', s.id)}" style="color:inherit">${esc(s.name)}</a></h2>
      <ul class="list">${items || '<li class="empty">No chapters yet.</li>'}</ul></section>`);
  }
  el.innerHTML = `<header class="page-head"><h1>My Chapters</h1><p>Class ${esc(cls)} · session ${esc(getSetting('session'))}</p></header>${blocks.join('') || '<p class="empty">No subjects yet.</p>'}`;
}

async function renderSubjectChapters(el, subjectIdValue) {
  const subject = await getSubject(subjectIdValue);
  if (!subject) { el.innerHTML = '<div class="card"><h2>Subject not found</h2><p class="empty"><a href="#/subjects">Back to My Subjects</a></p></div>'; return; }
  const [chapters, tcounts] = await Promise.all([listChapters(subject.id), topicCountsByChapter(subject.id)]);

  let currentPart = Symbol();
  const rows = chapters.map((c) => {
    let head = '';
    if (c.part !== currentPart) { currentPart = c.part; if (c.part) head = `<li class="part-head">${esc(c.part)}</li>`; }
    return `${head}<li class="row">
      <a class="row-main" href="${href('chapters', subject.id, c.id)}">
        <span class="row-title">${c.label ? esc(c.label) + ' · ' : ''}${esc(c.title)} ${badge(c)}</span>
        <span class="sub">${tcounts[c.id] || 0} topics</span>
      </a>${actions(c)}</li>`;
  }).join('');

  el.innerHTML = `
    <nav class="crumbs" aria-label="Breadcrumb"><a href="#/subjects">Subjects</a><span>›</span><span>${esc(subject.name)}</span></nav>
    <header class="page-head"><h1>${esc(subject.name)}</h1><p>Class ${esc(subject.classLevel)}${subject.sourceNote ? ' · ' + esc(subject.sourceNote) : ''}</p></header>
    <ul class="list">${rows || '<li class="empty">No chapters yet.</li>'}</ul>
    <form class="add-form" id="add-form">
      <label class="visually-hidden" for="new-item">Custom chapter name</label>
      <input id="new-item" type="text" placeholder="Add a custom chapter" autocomplete="off" maxlength="120">
      <button class="btn" type="submit">Add chapter</button>
    </form>
    <p class="form-error" id="err" role="alert"></p>`;

  wireEdits(el, chapters, 'chapters', () => renderSubjectChapters(el, subjectIdValue), 'chapter');
  el.querySelector('#add-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await addCustomChapter(subject, el.querySelector('#new-item').value); renderSubjectChapters(el, subjectIdValue); }
    catch (ex) { el.querySelector('#err').textContent = ex.message; }
  });
}

async function renderTopics(el, subjectIdValue, chapterIdValue) {
  const [subject, chapter] = await Promise.all([getSubject(subjectIdValue), getChapter(chapterIdValue)]);
  if (!subject || !chapter) { el.innerHTML = '<div class="card"><h2>Chapter not found</h2><p class="empty"><a href="#/subjects">Back to My Subjects</a></p></div>'; return; }
  const topics = await listTopics(chapter.id);

  const rows = topics.map((t) => `<li class="row">
      <span class="row-main plain"><span class="row-title">${esc(t.title)} ${badge(t)}</span></span>${actions(t)}</li>`).join('');

  el.innerHTML = `
    <nav class="crumbs" aria-label="Breadcrumb"><a href="#/subjects">Subjects</a><span>›</span><a href="${href('chapters', subject.id)}">${esc(subject.name)}</a><span>›</span><span>${chapter.label ? esc(chapter.label) : 'Chapter'}</span></nav>
    <header class="page-head"><h1>${esc(chapter.title)}</h1><p>${esc(subject.name)} · Class ${esc(subject.classLevel)}${chapter.part ? ' · ' + esc(chapter.part) : ''}</p></header>
    <ul class="list">${rows || '<li class="empty">No topics yet.</li>'}</ul>
    <form class="add-form" id="add-form">
      <label class="visually-hidden" for="new-item">Custom topic name</label>
      <input id="new-item" type="text" placeholder="Add a custom topic" autocomplete="off" maxlength="160">
      <button class="btn" type="submit">Add topic</button>
    </form>
    <p class="form-error" id="err" role="alert"></p>
    ${subject.sourceNote ? `<p class="source-note">Official topics: ${esc(subject.sourceNote)}.</p>` : ''}`;

  wireEdits(el, topics, 'topics', () => renderTopics(el, subjectIdValue, chapterIdValue), 'topic');
  el.querySelector('#add-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await addCustomTopic(chapter, el.querySelector('#new-item').value); renderTopics(el, subjectIdValue, chapterIdValue); }
    catch (ex) { el.querySelector('#err').textContent = ex.message; }
  });
}

function wireEdits(el, records, store, refresh, noun) {
  const err = el.querySelector('#err');
  el.querySelectorAll('[data-rename]').forEach((b) => b.addEventListener('click', async () => {
    const rec = records.find((r) => r.id === b.dataset.rename);
    const value = prompt(`Rename ${noun}`, rec.title);
    if (value === null) return;
    try { await renameCustom(store, rec.id, value); refresh(); } catch (ex) { err.textContent = ex.message; }
  }));
  el.querySelectorAll('[data-delete]').forEach((b) => b.addEventListener('click', async () => {
    const rec = records.find((r) => r.id === b.dataset.delete);
    const extra = store === 'chapters' ? ' and its topics' : '';
    if (!confirm(`Delete "${rec.title}"${extra}?`)) return;
    try { await softDeleteCustom(store, rec.id); refresh(); } catch (ex) { err.textContent = ex.message; }
  }));
}
