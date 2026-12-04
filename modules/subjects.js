import { getSetting, setSetting } from '../data/settings.js';
import { listSubjects, countsBySubject, addCustomSubject, renameCustom, softDeleteCustom } from '../data/curriculum-store.js';
import { esc, href } from '../shell/util.js';

export async function renderSubjects(el) {
  const cls = getSetting('classLevel');

  if (!cls) {
    el.innerHTML = `
      <header class="page-head"><h1>My Subjects</h1><p>Choose your class to see its subjects.</p></header>
      <div class="class-pick">
        <button type="button" class="btn" data-cls="11">Class 11</button>
        <button type="button" class="btn" data-cls="12">Class 12</button>
      </div>`;
    el.querySelectorAll('[data-cls]').forEach((b) =>
      b.addEventListener('click', async () => { await setSetting('classLevel', b.dataset.cls); renderSubjects(el); }));
    return;
  }

  const [subjects, counts] = await Promise.all([listSubjects(cls), countsBySubject()]);
  const rows = subjects.map((s) => {
    const c = counts[s.id] || { chapters: 0, topics: 0 };
    const custom = s.source === 'custom';
    return `<li class="row">
      <a class="row-main" href="${href('chapters', s.id)}">
        <span class="row-title">${esc(s.name)} ${custom ? '<span class="badge">Custom</span>' : '<span class="badge official">Official</span>'}</span>
        <span class="sub">${c.chapters} chapters · ${c.topics} topics</span>
      </a>
      ${custom ? `<span class="row-actions">
        <button type="button" class="btn-small" data-rename="${esc(s.id)}" aria-label="Rename ${esc(s.name)}">Rename</button>
        <button type="button" class="btn-small" data-delete="${esc(s.id)}" aria-label="Delete ${esc(s.name)}">Delete</button></span>` : ''}
    </li>`;
  }).join('');

  el.innerHTML = `
    <header class="page-head"><h1>My Subjects</h1><p>Class ${esc(cls)} · session ${esc(getSetting('session'))}</p></header>
    <ul class="list">${rows || '<li class="empty">No subjects yet.</li>'}</ul>
    <form class="add-form" id="add-subject">
      <label class="visually-hidden" for="new-subject">Custom subject name</label>
      <input id="new-subject" type="text" placeholder="Add a custom subject" autocomplete="off" maxlength="80">
      <button class="btn" type="submit">Add subject</button>
    </form>
    <p class="form-error" id="err" role="alert"></p>`;

  const err = el.querySelector('#err');
  el.querySelector('#add-subject').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await addCustomSubject(cls, el.querySelector('#new-subject').value); renderSubjects(el); }
    catch (ex) { err.textContent = ex.message; }
  });
  el.querySelectorAll('[data-rename]').forEach((b) => b.addEventListener('click', async () => {
    const current = subjects.find((s) => s.id === b.dataset.rename);
    const name = prompt('Rename subject', current.name);
    if (name === null) return;
    try { await renameCustom('subjects', current.id, name); renderSubjects(el); } catch (ex) { err.textContent = ex.message; }
  }));
  el.querySelectorAll('[data-delete]').forEach((b) => b.addEventListener('click', async () => {
    const current = subjects.find((s) => s.id === b.dataset.delete);
    if (!confirm(`Delete "${current.name}" and all its chapters and topics?`)) return;
    try { await softDeleteCustom('subjects', current.id); renderSubjects(el); } catch (ex) { err.textContent = ex.message; }
  }));
}
