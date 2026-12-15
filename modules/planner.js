// Study Planner: today, calendar, one day, availability and settings, exam goals and chapter priorities.
// Making a plan, missed tasks, the timetable and the focus timer are in planner-more.js.
import { listChapters } from '../data/curriculum-store.js';
import { getPlanConfig, setWeeklyRanges, setDateRanges, setPomodoro, setSessionMin, setNotify, setPriority, listTimetable, listGoals, addGoal, deleteGoal, listTasks, addTask, setTaskDone, updateTask, deleteTask, dueSummary, chapterSignals } from '../data/planner.js';
import { PL_DAYS, PL_PRIORITIES, plDateKey, plAddDays, plNiceDate, plParseKey, plWeekday, plDaysBetween, plFreeIntervals, plFromMin, plMonthGrid, plWeekKeys, plChapterWeight, plToMin, plIsMissed, plNowMin } from '../data/plan-calc.js';
import { allSubjects } from './card-form.js';
import { renderPlan, renderMissed, renderTimetable, renderFocus } from './planner-more.js';
import { esc, href } from '../shell/util.js';

const pnOpts = (items, selected, blank) => (blank !== undefined ? `<option value="">${esc(blank)}</option>` : '') + items.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(selected) ? 'selected' : ''}>${esc(l)}</option>`).join('');
const pnLink = 'text-decoration:none;display:inline-flex;align-items:center';
const pnQuiet = `${pnLink};padding:.4rem .9rem;min-height:44px;border-radius:var(--radius-sm)`;
export const pnCrumbs = (label) => `<nav class="fmCrumbs" aria-label="Breadcrumb"><a href="#/planner">Study Planner</a><span>›</span><span>${esc(label)}</span></nav>`;
export async function pnChapterNames() { const m = new Map(); for (const s of await allSubjects()) for (const c of await listChapters(s.id)) m.set(c.id, (c.label ? c.label + ' · ' : '') + c.title); return m; }
export const pnSubjectName = (subjects) => new Map(subjects.map((s) => [s.id, `Class ${s.classLevel} · ${s.name}`]));

export async function renderPlanner(el, section, params = []) {
  const [page, a] = params;
  if (page === 'calendar') return pnCalendar(el, a);
  if (page === 'day') return pnDay(el, a);
  if (page === 'setup') return pnSetup(el);
  if (page === 'goals') return pnGoals(el);
  if (page === 'plan') return renderPlan(el);
  if (page === 'missed') return renderMissed(el);
  if (page === 'timetable') return renderTimetable(el);
  if (page === 'focus') return renderFocus(el, a);
  return pnHome(el);
}

// ------------------------------------------------------------------ one task row (today and day pages)
export function pnTaskRow(t, names, today, nowMin, { focus = true } = {}) {
  const missed = plIsMissed(t, today, nowMin);
  return `<li class="row pn-task ${t.status === 'done' ? 'pn-done' : ''}" data-task="${esc(t.id)}">
    <label class="check" style="padding:0 .6rem"><input type="checkbox" data-done="${esc(t.id)}" ${t.status === 'done' ? 'checked' : ''} aria-label="Done: ${esc(t.activity)}"></label>
    <div class="row-main plain"><span class="row-title">${esc(t.start)}–${esc(t.end)} · ${esc(t.activity)}</span>
      <span class="sub">${esc(names.get(t.chapterId) || '')}${t.origin === 'plan' ? ' · from your plan' : ''}${t.movedFrom ? ' · moved from ' + esc(plNiceDate(t.movedFrom)) : ''}${missed ? ' · <strong>missed</strong>' : ''}</span>
      ${t.reason ? `<span class="sub">Why: ${esc(t.reason)}</span>` : ''}</div>
    ${focus && t.status !== 'done' ? `<div class="row-actions"><a class="btn-small" href="${href('planner', 'focus', t.id)}" style="${pnLink}">Focus timer</a></div>` : ''}</li>`;
}
function pnWireDone(el, after) { el.addEventListener('change', async (e) => { const c = e.target.closest('[data-done]'); if (!c) return; await setTaskDone(c.dataset.done, c.checked); after(); }); }

// ------------------------------------------------------------------ today
async function pnHome(el) {
  const [s, names, subjects] = await Promise.all([dueSummary(), pnChapterNames(), allSubjects()]);
  const tasks = (await listTasks({ from: s.today, to: s.today })), sn = pnSubjectName(subjects), now = plNowMin();
  const goals = await listGoals({ upcomingFrom: s.today });
  el.innerHTML = `<header class="page-head"><h1>Study Planner</h1><p>${esc(plNiceDate(s.today))}</p></header>
    ${s.missed.length ? `<section class="card pn-alert"><h2>${s.missed.length} missed task${s.missed.length === 1 ? '' : 's'}</h2><p class="sub">Nothing moves until you say so.</p><a class="btn" href="#/planner/missed" style="${pnLink}">See and fix missed tasks</a></section>` : ''}
    <section class="card"><h2>Today’s study tasks</h2>
      ${tasks.length ? `<ul class="list">${tasks.map((t) => pnTaskRow(t, names, s.today, now)).join('')}</ul>` : '<p class="empty">No tasks today. <a href="#/planner/plan">Make a plan</a> or <a href="' + href('planner', 'day', s.today) + '">add a task</a>.</p>'}</section>
    <section class="card"><h2>Upcoming examinations</h2>
      ${goals.length ? `<ul class="list">${goals.slice(0, 5).map((g) => { const d = plDaysBetween(s.today, g.date); return `<li class="row"><div class="row-main plain"><span class="row-title">${esc(g.name)}</span><span class="sub">${esc(sn.get(g.subjectId) || '')} · ${esc(plNiceDate(g.date))} · ${d === 0 ? 'today' : d === 1 ? 'tomorrow' : d + ' days left'}</span></div></li>`; }).join('')}</ul>` : '<p class="empty">No exams added. <a href="#/planner/goals">Add an exam date</a>.</p>'}</section>
    <div class="dash-grid">
      <a class="card ex-tile" href="#/planner/calendar"><h2>Calendar</h2><p class="sub">Month and week views.</p></a>
      <a class="card ex-tile" href="#/planner/plan"><h2>Make a plan</h2><p class="sub">Spread your chapters over your free hours before each exam.</p></a>
      <a class="card ex-tile" href="#/planner/timetable"><h2>School timetable</h2><p class="sub">Add your lessons so study is never planned over them.</p></a>
      <a class="card ex-tile" href="#/planner/setup"><h2>Free hours and settings</h2><p class="sub">When you can study, session length, focus timer, reminders.</p></a>
      <a class="card ex-tile" href="#/planner/goals"><h2>Exams and priorities</h2><p class="sub">Exam dates and how important each chapter is.</p></a>
      <a class="card ex-tile" href="#/planner/focus"><h2>Focus timer</h2><p class="sub">Pomodoro: work and break rounds.</p></a></div>`;
  pnWireDone(el, () => pnHome(el));
}

// ------------------------------------------------------------------ calendar
async function pnCalendar(el, startKey) {
  const today = plDateKey();
  let view = 'month', anchor = startKey && plParseKey(startKey) ? startKey : today;
  const [tasks, goals, tt, names] = await Promise.all([listTasks(), listGoals(), listTimetable(), pnChapterNames()]);
  const byDate = (k) => ({ tasks: tasks.filter((t) => t.date === k), exams: goals.filter((g) => g.date === k), lessons: tt.filter((x) => x.day === plWeekday(k)) });
  function draw() {
    const d = plParseKey(anchor);
    const nav = `<div class="session-tools"><button type="button" class="btn-small" data-go="-1">‹ ${view === 'month' ? 'Previous month' : 'Previous week'}</button>
      <strong>${view === 'month' ? esc(d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })) : esc(plNiceDate(plWeekKeys(anchor)[0]) + ' – ' + plNiceDate(plWeekKeys(anchor)[6]))}</strong>
      <button type="button" class="btn-small" data-go="1">${view === 'month' ? 'Next month' : 'Next week'} ›</button>
      <button type="button" class="btn-small" data-go="0">Today</button></div>
      <div class="seg" role="radiogroup" aria-label="View"><label><input type="radio" name="calview" value="month" ${view === 'month' ? 'checked' : ''}><span>Month</span></label><label><input type="radio" name="calview" value="week" ${view === 'week' ? 'checked' : ''}><span>Week</span></label></div>`;
    let body;
    if (view === 'month') {
      body = `<div class="pn-cal" role="grid"><div class="pn-cal-head">${PL_DAYS.map((x) => `<span>${x.slice(0, 3)}</span>`).join('')}</div>
        ${plMonthGrid(d.getFullYear(), d.getMonth()).map((w) => `<div class="pn-cal-row">${w.map((c) => { const it = byDate(c.key), n = it.tasks.length;
          return `<a class="pn-day ${c.inMonth ? '' : 'pn-out'} ${c.key === today ? 'pn-today' : ''}" href="${href('planner', 'day', c.key)}" aria-label="${esc(plNiceDate(c.key))}: ${n} task${n === 1 ? '' : 's'}${it.exams.length ? ', exam' : ''}"><span class="pn-num">${+c.key.slice(8)}</span>${n ? `<span class="pn-badge">${n}</span>` : ''}${it.exams.length ? '<span class="pn-exam">Exam</span>' : ''}</a>`; }).join('')}</div>`).join('')}</div>`;
    } else {
      body = plWeekKeys(anchor).map((k) => { const it = byDate(k); return `<section class="card"><h2><a href="${href('planner', 'day', k)}">${esc(plNiceDate(k))}</a></h2>
        ${it.exams.map((g) => `<p><span class="badge warn">Exam</span> ${esc(g.name)}</p>`).join('')}
        ${it.lessons.length ? `<p class="sub">School: ${it.lessons.map((l) => `${esc(l.start)} ${esc(l.title)}`).join(', ')}</p>` : ''}
        ${it.tasks.length ? `<ul class="list">${it.tasks.map((t) => `<li class="row"><div class="row-main plain"><span class="row-title">${esc(t.start)}–${esc(t.end)} · ${esc(t.activity)}${t.status === 'done' ? ' ✓' : ''}</span><span class="sub">${esc(names.get(t.chapterId) || '')}</span></div></li>`).join('')}</ul>` : '<p class="empty">No tasks.</p>'}</section>`; }).join('');
    }
    el.innerHTML = `${pnCrumbs('Calendar')}<header class="page-head"><h1>Calendar</h1></header>${nav}${body}`;
    el.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => {
      const n = Number(b.dataset.go);
      if (n === 0) anchor = today; else if (view === 'month') { const m = new Date(d.getFullYear(), d.getMonth() + n, 1); anchor = plDateKey(m); } else anchor = plAddDays(anchor, 7 * n);
      draw();
    }));
    el.querySelectorAll('input[name=calview]').forEach((r) => r.addEventListener('change', () => { view = r.value; draw(); }));
  }
  draw();
}

// ------------------------------------------------------------------ one day
async function pnDay(el, key) {
  if (!key || !plParseKey(key)) { el.innerHTML = `${pnCrumbs('Day')}<div class="card"><h2>That date is not valid</h2><p class="empty"><a href="#/planner/calendar">Back to the calendar</a></p></div>`; return; }
  const [config, tt, goals, names, subjects] = await Promise.all([getPlanConfig(), listTimetable(), listGoals(), pnChapterNames(), allSubjects()]);
  async function draw() {
    const tasks = await listTasks({ from: key, to: key }), today = plDateKey(), now = plNowMin(), wd = plWeekday(key), ex = config.exceptions[key];
    const lessons = tt.filter((x) => x.day === wd), exams = goals.filter((g) => g.date === key), free = plFreeIntervals(key, config, tt, tasks.map((t) => ({ start: t.start, end: t.end })));
    const hours = (ex ?? config.weekly[wd] ?? []);
    el.innerHTML = `${pnCrumbs(plNiceDate(key))}<header class="page-head"><h1>${esc(plNiceDate(key))}</h1></header>
      ${exams.map((g) => `<p class="notice"><strong>Exam:</strong> ${esc(g.name)}</p>`).join('')}
      ${lessons.length ? `<section class="card"><h2>School lessons</h2><ul class="list">${lessons.map((l) => `<li class="row"><div class="row-main plain"><span class="row-title">${esc(l.start)}–${esc(l.end)} · ${esc(l.title)}</span></div></li>`).join('')}</ul></section>` : ''}
      <section class="card"><h2>Study tasks</h2>${tasks.length ? `<ul class="list">${tasks.map((t) => pnTaskRow(t, names, today, now)).join('')}</ul>` : '<p class="empty">No tasks on this day.</p>'}
        ${tasks.length ? `<details><summary>Move or delete a task</summary>${tasks.map((t) => `<form class="card-form pn-move" data-move="${esc(t.id)}" novalidate><p class="sub">${esc(t.activity)}</p><div class="form-grid"><div class="field"><label>Date<input type="date" name="date" value="${esc(t.date)}"></label></div><div class="field"><label>Start<input type="time" name="start" value="${esc(t.start)}"></label></div><div class="field"><label>End<input type="time" name="end" value="${esc(t.end)}"></label></div></div><p class="form-error" role="alert"></p><div class="session-tools"><button class="btn-small" type="submit">Save</button><button class="btn-quiet" type="button" data-del="${esc(t.id)}">Delete this task</button></div></form>`).join('')}</details>` : ''}</section>
      <section class="card"><h2>Free study hours</h2>
        <p>${hours.length ? hours.map((r) => `${esc(r.start)}–${esc(r.end)}`).join(', ') : '<span class="empty">None set for this day.</span>'}${ex !== undefined ? ' <span class="badge warn">Changed for this day</span>' : ''}</p>
        <p class="sub">${free.length ? 'Still free after lessons and tasks: ' + free.map(([s, e]) => `${plFromMin(s)}–${plFromMin(e)}`).join(', ') : 'No free time left on this day.'}</p>
        <details><summary>Change my free hours for this day only</summary>
          <form class="card-form" id="pn-ex" novalidate><div class="form-grid"><div class="field"><label>From<input type="time" name="start"></label></div><div class="field"><label>Until<input type="time" name="end"></label></div></div>
            <p class="form-error" id="pn-ex-err" role="alert"></p>
            <div class="session-tools"><button class="btn-small" type="submit">Use these hours</button><button class="btn-quiet" type="button" id="pn-ex-none">Not available this day</button><button class="btn-quiet" type="button" id="pn-ex-reset" ${ex === undefined ? 'disabled' : ''}>Use my usual hours</button></div></form></details></section>
      <section class="card"><h2>Add a task</h2>
        <form class="card-form" id="pn-add" novalidate>
          <div class="form-grid"><div class="field"><label>Subject (optional)<select name="subjectId">${pnOpts(subjects.map((s) => [s.id, `Class ${s.classLevel} · ${s.name}`]), '', 'No subject')}</select></label></div>
            <div class="field"><label>Chapter (optional)<select name="chapterId" id="pn-ch" disabled><option value="">No chapter</option></select></label></div></div>
          <div class="field"><label>What will you do?<input type="text" name="activity" maxlength="120" placeholder="For example: Revise flashcards"></label></div>
          <div class="form-grid"><div class="field"><label>Start<input type="time" name="start"></label></div><div class="field"><label>End<input type="time" name="end"></label></div></div>
          <p class="form-error" id="pn-add-err" role="alert"></p><div class="session-tools"><button class="btn" type="submit">Add task</button></div></form></section>`;
    pnWireDone(el, draw);
    const sub = el.querySelector('[name=subjectId]'), ch = el.querySelector('#pn-ch');
    sub.addEventListener('change', async () => { ch.disabled = !sub.value; ch.innerHTML = '<option value="">No chapter</option>' + (sub.value ? (await listChapters(sub.value)).map((c) => `<option value="${esc(c.id)}">${esc((c.label ? c.label + ' · ' : '') + c.title)}</option>`).join('') : ''); });
    el.querySelector('#pn-add').addEventListener('submit', async (e) => { e.preventDefault(); const f = new FormData(e.target), err = el.querySelector('#pn-add-err'); err.textContent = '';
      try { await addTask({ date: key, subjectId: f.get('subjectId'), chapterId: f.get('chapterId'), activity: f.get('activity'), start: f.get('start'), end: f.get('end') }); draw(); } catch (ex2) { err.textContent = ex2.message; } });
    el.querySelectorAll('[data-move]').forEach((form) => form.addEventListener('submit', async (e) => { e.preventDefault(); const f = new FormData(form);
      try { await updateTask(form.dataset.move, { date: f.get('date'), start: f.get('start'), end: f.get('end') }); draw(); } catch (ex2) { form.querySelector('.form-error').textContent = ex2.message; } }));
    el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => { if (!confirm('Delete this task?')) return; await deleteTask(b.dataset.del); draw(); }));
    const exErr = el.querySelector('#pn-ex-err'), setEx = async (ranges) => { exErr.textContent = ''; try { await setDateRanges(key, ranges); Object.assign(config, await getPlanConfig()); draw(); } catch (ex2) { exErr.textContent = ex2.message; } };
    el.querySelector('#pn-ex').addEventListener('submit', (e) => { e.preventDefault(); const f = new FormData(e.target); setEx([{ start: f.get('start'), end: f.get('end') }]); });
    el.querySelector('#pn-ex-none').addEventListener('click', () => setEx([]));
    el.querySelector('#pn-ex-reset').addEventListener('click', () => setEx(null));
  }
  await draw();
}

// ------------------------------------------------------------------ free hours and settings
async function pnSetup(el) {
  let config = await getPlanConfig();
  async function draw(msg = '') {
    el.innerHTML = `${pnCrumbs('Free hours and settings')}<header class="page-head"><h1>Free hours and settings</h1><p>Tell the planner when you can study. It never plans outside these hours.</p></header>
      <p class="form-error" id="su-err" role="alert">${esc(msg)}</p>
      ${PL_DAYS.map((name, d) => `<section class="card"><h2>${name}</h2>
        ${(config.weekly[d] || []).length ? `<ul class="list">${config.weekly[d].map((r, i) => `<li class="row"><div class="row-main plain"><span class="row-title">${esc(r.start)}–${esc(r.end)}</span></div><div class="row-actions"><button type="button" class="btn-small" data-rm="${d}:${i}">Remove</button></div></li>`).join('')}</ul>` : '<p class="empty">Not studying this day.</p>'}
        <form class="card-form" data-add="${d}" novalidate><div class="form-grid"><div class="field"><label>From<input type="time" name="start"></label></div><div class="field"><label>Until<input type="time" name="end"></label></div></div><div class="session-tools"><button class="btn-small" type="submit">Add these hours</button></div></form></section>`).join('')}
      <section class="card"><h2>Study session length</h2><div class="field"><label for="su-sess">Minutes per study task</label><select id="su-sess">${pnOpts([15, 20, 25, 30, 35, 40, 45, 50, 60, 75, 90].map((n) => [n, `${n} minutes`]), config.sessionMin)}</select></div></section>
      <section class="card"><h2>Focus timer (Pomodoro)</h2><form class="card-form" id="su-pomo" novalidate><div class="form-grid"><div class="field"><label>Work minutes<input type="number" name="work" min="5" max="90" value="${config.pomodoro.work}" inputmode="numeric"></label></div><div class="field"><label>Break minutes<input type="number" name="brk" min="1" max="30" value="${config.pomodoro.brk}" inputmode="numeric"></label></div></div><div class="session-tools"><button class="btn-small" type="submit">Save</button></div></form></section>
      <section class="card"><h2>Reminders</h2><p>Reminders appear when you open the app and while it stays open. The app cannot wake up in the background, so nothing reaches you when it is closed.</p>
        <label class="check"><input type="checkbox" id="su-notify" ${config.notify ? 'checked' : ''}> Also show browser notifications while the app is open</label>
        <p class="sub" id="su-notify-note" role="status">${'Notification' in window ? (Notification.permission === 'denied' ? 'This browser has blocked notifications for this site.' : '') : 'This browser does not support notifications.'}</p></section>`;
    const err = (m) => draw(m), save = async (fn) => { try { config = await fn(); await draw(); } catch (ex) { await draw(ex.message); } };
    el.querySelectorAll('[data-add]').forEach((f) => f.addEventListener('submit', (e) => { e.preventDefault(); const d = Number(f.dataset.add), v = new FormData(f); save(() => setWeeklyRanges(d, [...(config.weekly[d] || []), { start: v.get('start'), end: v.get('end') }])); }));
    el.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { const [d, i] = b.dataset.rm.split(':').map(Number); save(() => setWeeklyRanges(d, config.weekly[d].filter((_, k) => k !== i))); }));
    el.querySelector('#su-sess').addEventListener('change', (e) => save(() => setSessionMin(e.target.value)));
    el.querySelector('#su-pomo').addEventListener('submit', (e) => { e.preventDefault(); const v = new FormData(e.target); save(() => setPomodoro(v.get('work'), v.get('brk'))); });
    el.querySelector('#su-notify').addEventListener('change', async (e) => {
      const note = el.querySelector('#su-notify-note');
      if (e.target.checked) {
        if (!('Notification' in window)) { e.target.checked = false; note.textContent = 'This browser does not support notifications.'; return; }
        const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
        if (p !== 'granted') { e.target.checked = false; note.textContent = 'Notifications were not allowed, so only in-app reminders will show.'; await setNotify(false); return; }
      }
      config = await setNotify(e.target.checked); note.textContent = '';
    });
    void err;
  }
  await draw();
}

// ------------------------------------------------------------------ exam goals and chapter priorities
async function pnGoals(el) {
  const subjects = await allSubjects(), sn = pnSubjectName(subjects); let subjectId = subjects[0]?.id || '';
  async function draw(msg = '') {
    const [goals, config] = await Promise.all([listGoals(), getPlanConfig()]), today = plDateKey();
    const chapters = subjectId ? await listChapters(subjectId) : [], sig = subjectId ? await chapterSignals(subjectId) : new Map();
    el.innerHTML = `${pnCrumbs('Exams and priorities')}<header class="page-head"><h1>Exams and priorities</h1></header>
      <section class="card"><h2>Exam dates</h2>
        ${goals.length ? `<ul class="list">${goals.map((g) => `<li class="row"><div class="row-main plain"><span class="row-title">${esc(g.name)}</span><span class="sub">${esc(sn.get(g.subjectId) || '')} · ${esc(plNiceDate(g.date))}${g.date < today ? ' · past' : ''}</span></div><div class="row-actions"><button type="button" class="btn-small" data-gdel="${esc(g.id)}">Delete</button></div></li>`).join('')}</ul>` : '<p class="empty">No exams added.</p>'}
        <form class="card-form" id="gl-add" novalidate><div class="form-grid"><div class="field"><label>Exam name<input type="text" name="name" maxlength="80" placeholder="For example: Term 1 Economics"></label></div>
          <div class="field"><label>Subject<select name="subjectId">${pnOpts(subjects.map((s) => [s.id, `Class ${s.classLevel} · ${s.name}`]), subjectId)}</select></label></div>
          <div class="field"><label>Exam date<input type="date" name="date"></label></div></div>
          <p class="form-error" id="gl-err" role="alert">${esc(msg)}</p><div class="session-tools"><button class="btn" type="submit">Add exam</button></div></form></section>
      <section class="card"><h2>How important is each chapter?</h2><p class="sub">High, Medium or Low is your choice. The plan gives more sessions to high priority chapters, chapters with many cards in Box 1, and chapters where your last test score was low.</p>
        <div class="field"><label for="gl-sub">Subject</label><select id="gl-sub">${pnOpts(subjects.map((s) => [s.id, `Class ${s.classLevel} · ${s.name}`]), subjectId)}</select></div>
        <ul class="list">${chapters.map((c) => { const p = config.priorities[c.id] || 'medium', s = sig.get(c.id) || {}, w = plChapterWeight({ priority: p, boxFrac: s.boxFrac || 0, scorePct: s.scorePct ?? null });
          return `<li class="row"><div class="row-main plain"><span class="row-title">${esc((c.label ? c.label + ' · ' : '') + c.title)}</span><span class="sub">${esc(w.reason)}</span></div><div class="row-actions"><select data-pr="${esc(c.id)}" aria-label="Priority of ${esc(c.title)}">${pnOpts(Object.entries(PL_PRIORITIES), p)}</select></div></li>`; }).join('')}</ul></section>`;
    el.querySelector('#gl-add').addEventListener('submit', async (e) => { e.preventDefault(); const f = new FormData(e.target); try { await addGoal({ name: f.get('name'), subjectId: f.get('subjectId'), date: f.get('date') }); draw(); } catch (ex) { el.querySelector('#gl-err').textContent = ex.message; } });
    el.querySelectorAll('[data-gdel]').forEach((b) => b.addEventListener('click', async () => { if (!confirm('Delete this exam date? Tasks already planned stay.')) return; await deleteGoal(b.dataset.gdel); draw(); }));
    el.querySelector('#gl-sub').addEventListener('change', (e) => { subjectId = e.target.value; draw(); });
    el.querySelectorAll('[data-pr]').forEach((s) => s.addEventListener('change', async () => { await setPriority(s.dataset.pr, s.value); draw(); }));
  }
  await draw();
}
