// Study Planner: the student's own sessions, week and day views, exam date reminders, and button-only suggestions.
import { listChapters } from '../data/curriculum-store.js';
import {
  TASK_TYPES, TASK_LINKS, dateStr, addDays, weekStart, parseDate, daysBetween, createSession, listSessions, markDone, markSkipped, reopenSession, moveSession, removeSession,
  minutesStudied, createExamDate, listExamDates, removeExamDate, countdown, suggestChapters,
} from '../data/planner.js';
import { allSubjects } from './card-form.js';
import { mountPicker } from './formulas.js';
import { esc } from '../shell/util.js';

const opts = (items, sel, blank) => (blank ? `<option value="">${esc(blank)}</option>` : '') + items.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(sel) ? 'selected' : ''}>${esc(l)}</option>`).join('');
const dayLabel = (s) => parseDate(s).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
const linkBtn = 'text-decoration:none;display:inline-flex;align-items:center';

export async function renderPlanner(el) {
  const subjects = await allSubjects(); const subj = new Map(subjects.map((s) => [s.id, s])); const chap = new Map();
  for (const s of subjects) for (const c of await listChapters(s.id)) chap.set(c.id, (c.label ? c.label + ' · ' : '') + c.title);
  const today = () => dateStr();
  let weekOf = weekStart(today()); let editing = null; let sugg = null;
  const form = { subjectId: subjects[0]?.id || '', chapterId: '', topicId: '' };

  el.innerHTML = `<header class="page-head"><h1>Study Planner</h1><p>Your own plan. Nothing here is scheduled for you.</p></header>
    <p class="notice" id="pl-sum" role="status"></p>
    <details class="card" id="pl-add"><summary><strong>Add a study session</strong></summary><div class="card-form">
      <div class="form-grid" id="pl-picker"></div>
      <div class="form-grid">
        <div class="field"><label for="pl-task">What will you do?</label><select id="pl-task">${opts(Object.entries(TASK_TYPES), 'cards')}</select></div>
        <div class="field"><label for="pl-date">Date</label><input type="date" id="pl-date" value="${today()}"></div>
        <div class="field"><label for="pl-time">Time (optional)</label><input type="time" id="pl-time"></div>
        <div class="field"><label for="pl-min">Minutes planned</label><input type="number" id="pl-min" min="5" max="600" value="30"></div></div>
      <div class="field"><label for="pl-note">Note (optional)</label><input type="text" id="pl-note" maxlength="300"></div>
      <p class="form-error" id="pl-err" role="alert"></p><div class="session-tools"><button type="button" class="btn" id="pl-save">Add to my plan</button></div></div></details>
    <h2 class="part-head">Overdue</h2><div id="pl-over"></div>
    <h2 class="part-head">Today</h2><div id="pl-today"></div>
    <h2 class="part-head">This week</h2>
    <div class="session-tools"><button type="button" class="btn-small" id="pl-prev">← Earlier week</button><strong id="pl-wk"></strong><button type="button" class="btn-small" id="pl-next">Later week →</button><button type="button" class="btn-small" id="pl-thisweek">This week</button></div>
    <div class="week" id="pl-week"></div>
    <details class="card" id="pl-hist"><summary><strong>History</strong> (done and skipped sessions)</summary><div id="pl-histlist"></div></details>
    <h2 class="part-head">Exam dates</h2>
    <div class="card"><p class="sub">A reminder only. Exam dates do not change your plan.</p><div class="form-grid">
      <div class="field"><label for="ex-sub">Subject</label><select id="ex-sub">${opts(subjects.map((s) => [s.id, `Class ${s.classLevel} · ${s.name}`]), '', 'Choose a subject')}</select></div>
      <div class="field"><label for="ex-date">Exam date</label><input type="date" id="ex-date"></div>
      <div class="field"><label for="ex-label">Label (optional)</label><input type="text" id="ex-label" maxlength="100" placeholder="For example: Half-yearly"></div></div>
      <p class="form-error" id="ex-err" role="alert"></p><div class="session-tools"><button type="button" class="btn-small" id="ex-add">Add exam date</button></div><div id="pl-exams"></div></div>
    <h2 class="part-head">Suggestions</h2>
    <div class="card"><p class="sub">Press the button to see chapters worth revisiting. Suggestions use only your own flashcards and test results, and you choose what to add.</p>
      <div class="session-tools"><button type="button" class="btn-small" id="pl-sg">Suggest chapters to revisit</button></div><div id="pl-sglist"></div></div>`;
  const q = (s) => el.querySelector(s);
  await mountPicker(q('#pl-picker'), form);

  const row = (s) => {
    const link = TASK_LINKS[s.taskType]; const overdue = s.status === 'planned' && s.plannedDate < today();
    const badge = s.status === 'done' ? '<span class="badge official">Done</span>' : s.status === 'skipped' ? '<span class="badge">Skipped</span>' : overdue ? '<span class="badge warn">Overdue</span>' : '<span class="badge">Planned</span>';
    let acts = '';
    if (editing?.id === s.id && editing.mode === 'done') acts = `<label class="sub">Minutes studied <input type="number" data-mn min="1" max="1000" value="${s.minutes}" style="width:6rem"></label><button type="button" class="btn-small" data-act="done-save" data-id="${esc(s.id)}">Save</button><button type="button" class="btn-small" data-act="cancel">Cancel</button>`;
    else if (editing?.id === s.id && editing.mode === 'move') acts = `<label class="sub">Move to <input type="date" data-mv value="${esc(s.plannedDate)}"></label><button type="button" class="btn-small" data-act="move-save" data-id="${esc(s.id)}">Move</button><button type="button" class="btn-small" data-act="cancel">Cancel</button>`;
    else if (s.status === 'planned') acts = `<button type="button" class="btn-small" data-act="done" data-id="${esc(s.id)}">Done</button><button type="button" class="btn-small" data-act="skip" data-id="${esc(s.id)}">Skip</button><button type="button" class="btn-small" data-act="move" data-id="${esc(s.id)}">Move</button><button type="button" class="btn-small" data-act="remove" data-id="${esc(s.id)}">Remove</button>`;
    else acts = `<button type="button" class="btn-small" data-act="reopen" data-id="${esc(s.id)}">Undo</button>`;
    return `<div class="card row-card pl-row" data-sid="${esc(s.id)}"><div><strong>${esc(TASK_TYPES[s.taskType])}</strong> ${badge}
      <p class="sub">${esc(subj.get(s.subjectId)?.name || '')} · ${esc(chap.get(s.chapterId) || '')}</p>
      <p class="sub">${esc(dayLabel(s.plannedDate))}${s.plannedTime ? ' ' + esc(s.plannedTime) : ''} · ${s.minutes} min planned${s.status === 'done' ? ` · ${s.minutesStudied} min studied` : ''}${s.movedFrom?.length ? ' · moved' : ''}${s.note ? ' · ' + esc(s.note) : ''}</p>
      ${link && s.status === 'planned' ? `<a class="btn-small" style="${linkBtn}" href="${link}">Go and study</a>` : ''}</div><div class="pl-acts">${acts}</div></div>`;
  };
  const list = (items, empty) => items.length ? items.map(row).join('') : `<p class="empty">${empty}</p>`;

  async function refresh() {
    const t = today(), all = await listSessions();
    const over = all.filter((s) => s.status === 'planned' && s.plannedDate < t), todays = all.filter((s) => s.plannedDate === t);
    const wk = Array.from({ length: 7 }, (_, i) => addDays(weekOf, i)); const mins = await minutesStudied(weekStart(t), addDays(weekStart(t), 6));
    q('#pl-sum').textContent = `Today: ${todays.filter((s) => s.status === 'done').length} of ${todays.length} done. Overdue: ${over.length}. Minutes studied this week: ${mins}.`;
    q('#pl-over').innerHTML = list(over, 'Nothing is overdue.'); q('#pl-today').innerHTML = list(todays, 'Nothing planned for today. Add a session above.');
    q('#pl-wk').textContent = `${dayLabel(wk[0])} to ${dayLabel(wk[6])}`;
    q('#pl-week').innerHTML = wk.map((d) => { const items = all.filter((s) => s.plannedDate === d); return `<section class="day ${d === t ? 'today' : ''}" aria-label="${esc(dayLabel(d))}"><h3>${esc(dayLabel(d))}${d === t ? ' (today)' : ''}</h3>${items.length ? items.map(row).join('') : '<p class="sub">Nothing planned.</p>'}</section>`; }).join('');
    q('#pl-histlist').innerHTML = list(all.filter((s) => s.status !== 'planned').reverse().slice(0, 30), 'No done or skipped sessions yet.');
    const ex = await listExamDates();
    q('#pl-exams').innerHTML = ex.length ? ex.map((e) => `<div class="row-card pick-row"><span><strong>${esc(subj.get(e.subjectId)?.name || '')}</strong>${e.label ? ' · ' + esc(e.label) : ''} · ${esc(dayLabel(e.date))} · <span class="badge ${e.date < t ? '' : 'official'}">${esc(countdown(e.date, t))}</span></span><button type="button" class="btn-small" data-act="ex-remove" data-id="${esc(e.id)}">Remove</button></div>`).join('') : '<p class="empty">No exam dates added.</p>';
    if (sugg) q('#pl-sglist').innerHTML = sugg.length ? sugg.map((x) => `<div class="row-card pick-row"><span><strong>${esc(subj.get(x.subjectId)?.name || '')} · ${esc(chap.get(x.chapterId) || '')}</strong> <span class="sub">${x.box1 ? x.box1 + ' card' + (x.box1 === 1 ? '' : 's') + ' in Box 1' : ''}${x.box1 && x.lost ? ' · ' : ''}${x.lost ? x.lost + ' mark' + (x.lost === 1 ? '' : 's') + ' lost in tests' : ''}</span></span>
      <span><input type="date" data-sd="${esc(x.chapterId)}" value="${t}" aria-label="Date for this session"><button type="button" class="btn-small" data-act="sg-add" data-c="${esc(x.chapterId)}" data-s="${esc(x.subjectId)}">Add to my plan</button></span></div>`).join('') : '<p class="empty">Nothing to suggest yet. Add flashcards or take a test in Examination Mode.</p>';
  }
  await refresh();

  q('#pl-save').addEventListener('click', async () => {
    q('#pl-err').textContent = '';
    try {
      await createSession({ subjectId: form.subjectId, chapterId: form.chapterId, topicId: form.topicId, taskType: q('#pl-task').value, plannedDate: q('#pl-date').value, plannedTime: q('#pl-time').value, minutes: q('#pl-min').value, note: q('#pl-note').value });
      q('#pl-note').value = ''; await refresh();
    } catch (e) { q('#pl-err').textContent = e.message; }
  });
  q('#pl-prev').addEventListener('click', () => { weekOf = addDays(weekOf, -7); refresh(); });
  q('#pl-next').addEventListener('click', () => { weekOf = addDays(weekOf, 7); refresh(); });
  q('#pl-thisweek').addEventListener('click', () => { weekOf = weekStart(today()); refresh(); });
  q('#ex-add').addEventListener('click', async () => {
    q('#ex-err').textContent = '';
    try { await createExamDate({ subjectId: q('#ex-sub').value, date: q('#ex-date').value, label: q('#ex-label').value }); q('#ex-label').value = ''; await refresh(); } catch (e) { q('#ex-err').textContent = e.message; }
  });
  q('#pl-sg').addEventListener('click', async () => { sugg = await suggestChapters(); await refresh(); });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return; const id = b.dataset.id, act = b.dataset.act; const rowEl = b.closest('.pl-row');
    try {
      if (act === 'done') editing = { id, mode: 'done' };
      else if (act === 'move') editing = { id, mode: 'move' };
      else if (act === 'cancel') editing = null;
      else if (act === 'done-save') { await markDone(id, rowEl.querySelector('[data-mn]').value); editing = null; }
      else if (act === 'move-save') { await moveSession(id, rowEl.querySelector('[data-mv]').value); editing = null; }
      else if (act === 'skip') await markSkipped(id);
      else if (act === 'reopen') await reopenSession(id);
      else if (act === 'remove') { if (confirm('Remove this session from your plan?')) await removeSession(id); }
      else if (act === 'ex-remove') await removeExamDate(id);
      else if (act === 'sg-add') await createSession({ subjectId: b.dataset.s, chapterId: b.dataset.c, taskType: 'cards', plannedDate: el.querySelector(`[data-sd="${CSS.escape(b.dataset.c)}"]`).value, minutes: 20, note: 'Suggested from my cards and test results' });
      else return;
      await refresh();
    } catch (x) { alert(x.message); }
  });
}
