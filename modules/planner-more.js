// Study Planner screens: make a plan, fix missed tasks, school timetable (with PDF import), and the focus (Pomodoro) timer.
// A plan or a move is only shown as a preview. Nothing changes until the student presses the button that applies it.
import { buildPlanInputs, keepTasksFor, applyPlan, applyMoves, missedTasks, listTasks, setTaskDone, deleteTask, getTask, listTimetable, addTimetableRows, deleteTimetableRow, getPlanConfig, listGoals, logPomodoro, listPomodoro } from '../data/planner.js';
import { PL_DAYS, plGeneratePlan, plRedistribute, plParseTimetable, plPomodoro, plDateKey, plNowMin, plNiceDate, plToMin, plFromMin } from '../data/plan-calc.js';
import { listChapters } from '../data/curriculum-store.js';
import { openPdf } from '../import/pdf.js';
import { MAX_FILE_BYTES } from '../import/extract.js';
import { allSubjects } from './card-form.js';
import { showBanner } from '../shell/updates.js';
import { esc, href } from '../shell/util.js';

const pmLink = 'text-decoration:none;display:inline-flex;align-items:center';
const pmQuiet = `${pmLink};padding:.4rem .9rem;min-height:44px;border-radius:var(--radius-sm)`;
const pmCrumbs = (label) => `<nav class="fmCrumbs" aria-label="Breadcrumb"><a href="#/planner">Study Planner</a><span>›</span><span>${esc(label)}</span></nav>`;
async function pmNames() { const m = new Map(); for (const s of await allSubjects()) for (const c of await listChapters(s.id)) m.set(c.id, (c.label ? c.label + ' · ' : '') + c.title); return m; }
const pmGroup = (tasks) => { const g = new Map(); for (const t of tasks) { if (!g.has(t.date)) g.set(t.date, []); g.get(t.date).push(t); } return [...g.entries()]; };

// ------------------------------------------------------------------ make a plan
export async function renderPlan(el) {
  const [inputs, names] = await Promise.all([buildPlanInputs(), pmNames()]), { config, goals, timetable, today } = inputs;
  const weekMin = Object.values(config.weekly).flat().reduce((t, r) => t + Math.max(0, plToMin(r.end) - plToMin(r.start)), 0);
  el.innerHTML = `${pmCrumbs('Make a plan')}<header class="page-head"><h1>Make a plan</h1><p>The plan fills your free hours before each exam. Nothing is saved until you press “Use this plan”.</p></header>
    <section class="card"><h2>What the plan will use</h2>
      <ul><li>${goals.length ? `${goals.length} upcoming exam${goals.length === 1 ? '' : 's'}: ${goals.map((g) => `${esc(g.name)} (${esc(plNiceDate(g.date))})`).join(', ')}` : '<strong>No upcoming exams.</strong> <a href="#/planner/goals">Add an exam date</a>.'}</li>
        <li>${weekMin ? `${Math.round(weekMin / 6) / 10} free study hours a week` : '<strong>No free hours set.</strong> <a href="#/planner/setup">Set your free hours</a>.'}</li>
        <li>${timetable.length} school lesson${timetable.length === 1 ? '' : 's'} kept free of study</li><li>Study sessions of ${config.sessionMin} minutes</li></ul>
      <p class="sub">Chapters get more sessions when you gave them High priority, many of their flashcards are in Box 1, or your last test score on them was low. Tasks you ticked done and tasks you added yourself stay where they are.</p>
      <div class="session-tools"><button type="button" class="btn" id="pl-make" ${goals.length && weekMin ? '' : 'disabled'}>Make a plan</button></div></section>
    <div id="pl-out"></div>`;
  el.querySelector('#pl-make').addEventListener('click', async () => {
    const out = el.querySelector('#pl-out'), keep = await keepTasksFor(today);
    const r = plGeneratePlan({ today, goals, chapters: inputs.chapters, config, timetable, keepTasks: keep, sessionMin: config.sessionMin, nowMin: plNowMin() });
    out.innerHTML = `<section class="card"><h2>Proposed plan</h2>
      ${r.report.map((x) => `<p>${x.problem ? '<span class="badge warn">Check</span> ' : '<span class="badge official">OK</span> '}<strong>${esc(x.name)}</strong>: ${x.placed} of ${x.needed} study sessions fit. ${esc(x.problem)}</p>`).join('')}
      ${r.tasks.length ? pmGroup(r.tasks).map(([d, ts]) => `<h3 class="part-head">${esc(plNiceDate(d))}</h3><ul class="list">${ts.map((t) => `<li class="row"><div class="row-main plain"><span class="row-title">${esc(t.start)}–${esc(t.end)} · ${esc(t.activity)}</span><span class="sub">${esc(names.get(t.chapterId) || '')}</span><span class="sub">Why: ${esc(t.reason)}</span></div></li>`).join('')}</ul>`).join('')
        : '<p class="empty">No study sessions could be placed.</p>'}
      <p class="form-error" id="pl-err" role="alert"></p>
      <div class="session-tools"><button type="button" class="btn" id="pl-use" ${r.tasks.length ? '' : 'disabled'}>Use this plan</button><button type="button" class="btn-quiet" id="pl-drop">Discard</button></div>
      <p class="sub" id="pl-done" role="status"></p></section>`;
    out.querySelector('#pl-drop').addEventListener('click', () => { out.innerHTML = ''; });
    out.querySelector('#pl-use').addEventListener('click', async () => {
      const btn = out.querySelector('#pl-use'); btn.disabled = true;
      try { const s = await applyPlan(r.tasks, today); out.querySelector('#pl-done').innerHTML = `Plan saved: ${s.added} task${s.added === 1 ? '' : 's'} added${s.removed ? `, ${s.removed} older planned task${s.removed === 1 ? '' : 's'} replaced` : ''}. <a href="#/planner">Open today’s tasks</a>.`; }
      catch (ex) { out.querySelector('#pl-err').textContent = `The plan could not be saved: ${ex.message}`; btn.disabled = false; }
    });
  });
}

// ------------------------------------------------------------------ missed tasks
export async function renderMissed(el) {
  const today = plDateKey(), nm = plNowMin();
  const [missed, names, inputs] = await Promise.all([missedTasks(today, nm), pmNames(), buildPlanInputs(today)]);
  if (!missed.length) { el.innerHTML = `${pmCrumbs('Missed tasks')}<header class="page-head"><h1>Missed tasks</h1></header><div class="card"><p class="empty">No missed tasks. <a href="#/planner">Back to today</a></p></div>`; return; }
  const ids = new Set(missed.map((t) => t.id)), keep = (await listTasks()).filter((t) => !ids.has(t.id));
  const wOf = new Map(inputs.chapters.map((c) => [c.id, c.weight]));
  const r = plRedistribute({ missed: missed.map((t) => ({ ...t, weight: wOf.get(t.chapterId) || 0 })), today, nowMin: nm, goals: inputs.goals, config: inputs.config, timetable: inputs.timetable, keepTasks: keep });
  const byId = new Map(missed.map((t) => [t.id, t]));
  el.innerHTML = `${pmCrumbs('Missed tasks')}<header class="page-head"><h1>Missed tasks</h1><p>${missed.length} task${missed.length === 1 ? '' : 's'} not done in time. Here is where they could go. Nothing moves until you press the button.</p></header>
    <section class="card"><h2>Proposed new times</h2>${r.moves.length ? `<ul class="list">${r.moves.map((m) => { const t = byId.get(m.taskId); return `<li class="row"><div class="row-main plain"><span class="row-title">${esc(t.activity)}</span><span class="sub">${esc(names.get(t.chapterId) || '')}</span><span class="sub">Was ${esc(plNiceDate(t.date))} ${esc(t.start)} → now ${esc(plNiceDate(m.date))} ${esc(m.start)}–${esc(m.end)}</span></div></li>`; }).join('')}</ul>` : '<p class="empty">Nothing could be placed.</p>'}
      ${r.unplaced.length ? `<p class="notice">${r.unplaced.length} task${r.unplaced.length === 1 ? ' has' : 's have'} no free place before the exam: ${r.unplaced.map((id) => esc(byId.get(id).activity)).join(', ')}. Add free hours, or move them by hand.</p>` : ''}
      <p class="form-error" id="ms-err" role="alert"></p>
      <div class="session-tools"><button type="button" class="btn" id="ms-go" ${r.moves.length ? '' : 'disabled'}>Move them as shown</button><a class="btn-quiet" href="#/planner" style="${pmQuiet}">Leave them for now</a></div><p class="sub" id="ms-done" role="status"></p></section>
    <section class="card"><h2>Or deal with each one yourself</h2><ul class="list">${missed.map((t) => `<li class="row"><div class="row-main plain"><span class="row-title">${esc(plNiceDate(t.date))} ${esc(t.start)} · ${esc(t.activity)}</span><span class="sub">${esc(names.get(t.chapterId) || '')}</span></div><div class="row-actions"><button type="button" class="btn-small" data-done="${esc(t.id)}">I did it</button><button type="button" class="btn-small" data-del="${esc(t.id)}">Delete</button></div></li>`).join('')}</ul></section>`;
  el.querySelector('#ms-go').addEventListener('click', async (e) => {
    e.target.disabled = true;
    try { const n = await applyMoves(r.moves); el.querySelector('#ms-done').innerHTML = `${n} task${n === 1 ? '' : 's'} moved. <a href="#/planner/calendar">See the calendar</a>.`; }
    catch (ex) { el.querySelector('#ms-err').textContent = `Could not move them: ${ex.message}`; e.target.disabled = false; }
  });
  el.querySelectorAll('[data-done]').forEach((b) => b.addEventListener('click', async () => { await setTaskDone(b.dataset.done, true); renderMissed(el); }));
  el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => { if (!confirm('Delete this task?')) return; await deleteTask(b.dataset.del); renderMissed(el); }));
}

// ------------------------------------------------------------------ school timetable
export async function renderTimetable(el) {
  async function draw(msg = '') {
    const rows = await listTimetable();
    el.innerHTML = `${pmCrumbs('School timetable')}<header class="page-head"><h1>School timetable</h1><p>Lessons listed here are kept free of study.</p></header>
      <p class="form-error" id="tt-err" role="alert">${esc(msg)}</p>
      <section class="card"><h2>Your lessons</h2>${rows.length ? PL_DAYS.map((name, d) => { const day = rows.filter((r) => r.day === d); return day.length ? `<h3 class="part-head">${name}</h3><ul class="list">${day.map((r) => `<li class="row"><div class="row-main plain"><span class="row-title">${esc(r.start)}–${esc(r.end)} · ${esc(r.title)}</span></div><div class="row-actions"><button type="button" class="btn-small" data-del="${esc(r.id)}">Delete</button></div></li>`).join('')}</ul>` : ''; }).join('') : '<p class="empty">No lessons yet.</p>'}</section>
      <section class="card"><h2>Add a lesson</h2><form class="card-form" id="tt-add" novalidate><div class="form-grid">
        <div class="field"><label>Day<select name="day">${PL_DAYS.map((n, i) => `<option value="${i}">${n}</option>`).join('')}</select></label></div>
        <div class="field"><label>Start<input type="time" name="start"></label></div><div class="field"><label>End<input type="time" name="end"></label></div>
        <div class="field"><label>Lesson<input type="text" name="title" maxlength="80" placeholder="For example: Economics"></label></div></div><div class="session-tools"><button class="btn" type="submit">Add lesson</button></div></form></section>
      <section class="card"><h2>Read a timetable from a PDF</h2><p class="sub">The app reads the text of the PDF and guesses the lessons. Timetable layouts vary a lot, so you will check and correct every row before anything is saved. Scanned PDFs and photos cannot be read here; add those lessons by hand.</p>
        <div class="field"><label for="tt-file">PDF file</label><input type="file" id="tt-file" accept=".pdf,application/pdf"></div><p class="sub" id="tt-status" role="status"></p><div id="tt-review"></div></section>`;
    el.querySelector('#tt-add').addEventListener('submit', async (e) => { e.preventDefault(); const f = new FormData(e.target); try { await addTimetableRows([{ day: f.get('day'), start: f.get('start'), end: f.get('end'), title: f.get('title') }]); draw(); } catch (ex) { el.querySelector('#tt-err').textContent = ex.message; } });
    el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => { await deleteTimetableRow(b.dataset.del); draw(); }));
    el.querySelector('#tt-file').addEventListener('change', async (e) => {
      const file = e.target.files[0], status = el.querySelector('#tt-status'), out = el.querySelector('#tt-review'); out.innerHTML = ''; if (!file) return;
      try {
        if (file.size > MAX_FILE_BYTES) throw new Error('This file is larger than 25 MB.');
        status.textContent = 'Reading the PDF…';
        const doc = await openPdf(await file.arrayBuffer()), lines = [];
        for (let i = 0; i < doc.pageCount; i++) for (const l of await doc.cleanLines(i)) lines.push(l.text);
        if (!lines.length) throw new Error('This PDF has no readable text (it may be a scan). Add the lessons by hand.');
        const { rows, notes } = plParseTimetable(lines); status.textContent = '';
        if (!rows.length) { status.textContent = `No lessons could be found in this PDF.${notes.length ? ' ' + notes.join(' ') : ''} Add them by hand.`; return; }
        out.innerHTML = `${notes.length ? `<div class="notice">${notes.map(esc).join('<br>')}</div>` : ''}<p class="sub">${rows.length} lesson${rows.length === 1 ? '' : 's'} found. Rows marked “check” are guesses. Untick any that are wrong.</p>
          <div class="table-wrap"><table class="ex-table"><thead><tr><th>Use</th><th>Day</th><th>Start</th><th>End</th><th>Lesson</th></tr></thead><tbody>${rows.map((r, i) => `<tr data-r="${i}"><td><input type="checkbox" checked aria-label="Use this lesson"></td>
            <td><select>${PL_DAYS.map((n, d) => `<option value="${d}" ${d === r.day ? 'selected' : ''}>${n}</option>`).join('')}</select></td><td><input type="time" value="${esc(r.start)}"></td><td><input type="time" value="${esc(r.end)}"></td>
            <td><input type="text" value="${esc(r.title)}" maxlength="80">${r.sure ? '' : ' <span class="badge warn">check</span>'}</td></tr>`).join('')}</tbody></table></div>
          <p class="form-error" id="tt-save-err" role="alert"></p><div class="session-tools"><button type="button" class="btn" id="tt-save">Save the ticked lessons</button></div>`;
        out.querySelector('#tt-save').addEventListener('click', async () => {
          const picked = [...out.querySelectorAll('tbody tr')].filter((tr) => tr.querySelector('input[type=checkbox]').checked).map((tr) => ({ day: tr.querySelector('select').value, start: tr.querySelectorAll('input[type=time]')[0].value, end: tr.querySelectorAll('input[type=time]')[1].value, title: tr.querySelector('input[type=text]').value }));
          try { if (!picked.length) throw new Error('Tick at least one lesson.'); await addTimetableRows(picked); draw(); } catch (ex) { out.querySelector('#tt-save-err').textContent = ex.message; }
        });
      } catch (ex) { status.textContent = ''; out.innerHTML = `<p class="form-error" role="alert">The PDF could not be used: ${esc(ex.message)}</p>`; }
    });
  }
  await draw();
}

// ------------------------------------------------------------------ focus timer (Pomodoro)
let pmSession = null;   // { startedAt, work, brk, taskId, logged, phase } kept while the app stays open
export async function renderFocus(el, taskId) {
  const config = await getPlanConfig(), today = plDateKey(), tasks = (await listTasks({ from: today, to: today })).filter((t) => t.status === 'todo');
  const selected = taskId && (await getTask(taskId)) ? taskId : (pmSession?.taskId || '');
  const clock = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  async function notifyPhase(text) {
    showBanner(text, [{ label: 'OK', primary: true, onClick: () => {} }]);
    if (config.notify && 'Notification' in window && Notification.permission === 'granted') { try { new Notification('Focus timer', { body: text }); } catch { /* ignore */ } }
  }
  async function draw() {
    const log = (await listPomodoro()).filter((l) => plDateKey(new Date(l.at)) === today), mins = log.reduce((t, l) => t + l.minutes, 0);
    el.innerHTML = `${pmCrumbs('Focus timer')}<header class="page-head"><h1>Focus timer</h1><p>${config.pomodoro.work} minutes of work, then ${config.pomodoro.brk} minutes of break, again and again. You can change these in Free hours and settings.</p></header>
      <section class="card"><div class="field"><label for="fc-task">Task (optional)</label><select id="fc-task" ${pmSession ? 'disabled' : ''}><option value="">No task</option>${tasks.map((t) => `<option value="${esc(t.id)}" ${t.id === selected ? 'selected' : ''}>${esc(t.start)} · ${esc(t.activity)}</option>`).join('')}</select></div>
        <p class="ex-score" id="fc-clock" aria-live="off">${pmSession ? '' : clock(config.pomodoro.work * 60)}</p><p id="fc-phase" role="status">${pmSession ? '' : 'Ready'}</p>
        <div class="session-tools"><button type="button" class="btn" id="fc-start" ${pmSession ? 'hidden' : ''}>Start</button><button type="button" class="btn-quiet" id="fc-stop" ${pmSession ? '' : 'hidden'}>Stop</button><button type="button" class="btn-quiet" id="fc-done" ${selected ? '' : 'hidden'}>Mark this task done</button></div>
        <p class="sub">The timer counts from the moment you press Start, so it stays right if the screen sleeps. It can only remind you while the app is open.</p></section>
      <section class="card"><h2>Today</h2><p>${log.length} focus round${log.length === 1 ? '' : 's'}, ${mins} minutes.</p></section>`;
    const $ = (s) => el.querySelector(s);
    $('#fc-start').addEventListener('click', () => { pmSession = { startedAt: Date.now(), work: config.pomodoro.work, brk: config.pomodoro.brk, taskId: $('#fc-task').value, logged: 0, phase: 'work' }; draw(); });
    $('#fc-stop').addEventListener('click', () => { pmSession = null; draw(); });
    $('#fc-done').addEventListener('click', async () => { const id = pmSession?.taskId || $('#fc-task').value; if (id) { await setTaskDone(id, true); $('#fc-done').hidden = true; $('#fc-phase').textContent = 'Task marked done.'; } });
    if (pmSession) tick();
  }
  async function tick() {
    if (!pmSession) return;
    const s = pmSession, p = plPomodoro(s);
    if (p.workDone > s.logged) { for (let i = s.logged; i < p.workDone; i++) await logPomodoro({ taskId: s.taskId, minutes: s.work }); s.logged = p.workDone; if (el.isConnected) notifyPhase(`Round ${p.workDone} done. ${p.phase === 'break' ? 'Take a break.' : 'Back to work.'}`); }
    else if (p.phase !== s.phase) { s.phase = p.phase; if (el.isConnected) notifyPhase(p.phase === 'work' ? 'Break is over. Back to work.' : 'Break time.'); }
    if (!el.isConnected) return;
    const c = el.querySelector('#fc-clock'), ph = el.querySelector('#fc-phase');
    if (c) { c.textContent = clock(p.remainingSec); ph.textContent = `${p.phase === 'work' ? 'Work' : 'Break'} · rounds finished: ${p.workDone}`; }
    clearTimeout(tick.t); tick.t = setTimeout(tick, 1000);
  }
  await draw();
}
