// Study Planner storage: availability and settings, school timetable, exam goals, study tasks, Pomodoro log.
// Deletes are soft. Nothing here moves or removes a task without the student's approval (the screens ask first).
import { dbGet, dbGetAll, dbPut, dbPutAcross, newId } from './db.js';
import { announceDelete } from './recycle.js';
import { listChapters } from './curriculum-store.js';
import { boxCounts } from './flashcards.js';
import { listExamAttempts } from './exams.js';
import { examResult } from './exam-calc.js';
import { PL_PRIORITIES, plToMin, plFromMin, plRangeValid, plValidKey, plDateKey, plNowMin, plChapterWeight, plIsMissed, plAddDays, plDaysBetween } from './plan-calc.js';

const plText = (v, n) => String(v ?? '').trim().slice(0, n);
const plAlive = (r) => r && !r.deletedAt;
export const PL_DEFAULT_CONFIG = { id: 'main', weekly: {}, exceptions: {}, priorities: {}, pomodoro: { work: 25, brk: 5 }, sessionMin: 30, notify: false };

// ------------------------------------------------------------------ settings and availability
export async function getPlanConfig() { const c = await dbGet('planConfig', 'main'); return { ...PL_DEFAULT_CONFIG, ...(c || {}), pomodoro: { ...PL_DEFAULT_CONFIG.pomodoro, ...(c?.pomodoro || {}) } }; }
async function plSave(c) { await dbPut('planConfig', c); return c; }
export function plCheckRanges(ranges) {
  const r = (ranges || []).map((x) => ({ start: plText(x.start, 5), end: plText(x.end, 5) }));
  if (r.some((x) => !plRangeValid(x))) throw new Error('Every time range needs a start and an end, and the end must be after the start.');
  r.sort((a, b) => plToMin(a.start) - plToMin(b.start));
  for (let i = 1; i < r.length; i++) if (plToMin(r[i].start) < plToMin(r[i - 1].end)) throw new Error('Time ranges on the same day must not overlap.');
  return r;
}
export async function setWeeklyRanges(day, ranges) {
  if (!(day >= 0 && day <= 6)) throw new Error('Choose a day of the week.');
  const c = await getPlanConfig(); c.weekly = { ...c.weekly, [day]: plCheckRanges(ranges) }; return plSave(c);
}
export async function setDateRanges(dateKey, ranges) {   // ranges null removes the exception; [] means not available that day
  if (!plValidKey(dateKey)) throw new Error('That date is not valid.');
  const c = await getPlanConfig(); const ex = { ...c.exceptions };
  if (ranges === null) delete ex[dateKey]; else ex[dateKey] = plCheckRanges(ranges);
  c.exceptions = ex; return plSave(c);
}
export async function setPomodoro(work, brk) {
  work = Number(work); brk = Number(brk);
  if (!Number.isInteger(work) || work < 5 || work > 90) throw new Error('Work time must be a whole number of minutes from 5 to 90.');
  if (!Number.isInteger(brk) || brk < 1 || brk > 30) throw new Error('Break time must be a whole number of minutes from 1 to 30.');
  const c = await getPlanConfig(); c.pomodoro = { work, brk }; return plSave(c);
}
export async function setSessionMin(n) {
  n = Number(n); if (!Number.isInteger(n) || n < 15 || n > 90 || n % 5) throw new Error('A study session must be 15 to 90 minutes, in steps of 5.');
  const c = await getPlanConfig(); c.sessionMin = n; return plSave(c);
}
export async function setNotify(on) { const c = await getPlanConfig(); c.notify = !!on; return plSave(c); }
export async function setPriority(chapterId, p) {
  if (!PL_PRIORITIES[p]) throw new Error('Choose High, Medium or Low.');
  const c = await getPlanConfig(); c.priorities = { ...c.priorities, [chapterId]: p }; return plSave(c);
}

// ------------------------------------------------------------------ school timetable
function ttClean(f) {
  const t = { day: Number(f.day), start: plText(f.start, 5), end: plText(f.end, 5), title: plText(f.title, 80) };
  if (!(t.day >= 0 && t.day <= 6)) throw new Error('Choose a day of the week.');
  if (!plRangeValid(t)) throw new Error('Give a start time and an end time, with the end after the start.');
  if (!t.title) throw new Error('Write what the lesson is.');
  return t;
}
export async function addTimetableRows(rows) { const now = Date.now(), recs = rows.map((r) => ({ id: newId(), ...ttClean(r), createdAt: now, deletedAt: null })); if (recs.length) await dbPutAcross(recs.map((r) => ['timetable', r])); return recs; }
export async function updateTimetableRow(id, f) { const s = await dbGet('timetable', id); if (!plAlive(s)) throw new Error('This lesson was not found.'); const r = { ...s, ...ttClean(f) }; await dbPut('timetable', r); return r; }
export async function deleteTimetableRow(id) { const s = await dbGet('timetable', id); if (s && !s.deletedAt) { await dbPut('timetable', { ...s, deletedAt: Date.now() }); announceDelete('timetable', id); } }
export async function listTimetable() { return (await dbGetAll('timetable')).filter(plAlive).sort((a, b) => a.day - b.day || plToMin(a.start) - plToMin(b.start)); }

// ------------------------------------------------------------------ exam goals
export async function addGoal(f) {
  const g = { name: plText(f.name, 80), subjectId: f.subjectId || '', date: plText(f.date, 10) };
  if (g.name.length < 2) throw new Error('Give the exam a name.');
  if (!g.subjectId) throw new Error('Choose a subject.');
  if (!plValidKey(g.date)) throw new Error('Choose the exam date.');
  const rec = { id: newId(), ...g, createdAt: Date.now(), deletedAt: null }; await dbPut('planGoals', rec); return rec;
}
export async function deleteGoal(id) { const s = await dbGet('planGoals', id); if (s && !s.deletedAt) { await dbPut('planGoals', { ...s, deletedAt: Date.now() }); announceDelete('planGoals', id); } }
export async function listGoals({ upcomingFrom = null } = {}) { return (await dbGetAll('planGoals')).filter(plAlive).filter((g) => !upcomingFrom || g.date >= upcomingFrom).sort((a, b) => a.date.localeCompare(b.date)); }

// ------------------------------------------------------------------ study tasks
function taskClean(f) {
  const t = { date: plText(f.date, 10), start: plText(f.start, 5), end: plText(f.end, 5), subjectId: f.subjectId || '', chapterId: f.chapterId || '', activity: plText(f.activity, 120), reason: plText(f.reason, 400) };
  if (!plValidKey(t.date)) throw new Error('Choose a valid date.');
  if (!plRangeValid(t)) throw new Error('Give a start time and an end time, with the end after the start.');
  if (!t.activity) throw new Error('Write what you will do.');
  t.minutes = plToMin(t.end) - plToMin(t.start); return t;
}
export async function addTask(f, origin = 'manual') {
  const rec = { id: newId(), ...taskClean(f), goalId: f.goalId || '', origin, status: 'todo', doneAt: null, movedFrom: null, createdAt: Date.now(), deletedAt: null };
  await dbPut('planTasks', rec); return rec;
}
export async function getTask(id) { const t = await dbGet('planTasks', id); return plAlive(t) ? t : null; }
export async function listTasks({ from = '', to = '' } = {}) { return (await dbGetAll('planTasks')).filter(plAlive).filter((t) => (!from || t.date >= from) && (!to || t.date <= to)).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)); }
export async function setTaskDone(id, done) { const t = await getTask(id); if (!t) throw new Error('This task was not found.'); const r = { ...t, status: done ? 'done' : 'todo', doneAt: done ? Date.now() : null }; await dbPut('planTasks', r); return r; }
export async function updateTask(id, f) { const t = await getTask(id); if (!t) throw new Error('This task was not found.'); const r = { ...t, ...taskClean({ ...t, ...f }) }; await dbPut('planTasks', r); return r; }
export async function deleteTask(id) { const t = await getTask(id); if (t) { await dbPut('planTasks', { ...t, deletedAt: Date.now() }); announceDelete('planTasks', id); } }
const replaceable = (t, from) => t.origin === 'plan' && t.status === 'todo' && t.date >= from;
// Tasks that a new plan must work around: done tasks, the student's own tasks and anything before the plan starts.
export async function keepTasksFor(from) { return (await listTasks()).filter((t) => !replaceable(t, from)); }
// The student approved a plan: old planned (not done) tasks from that date on are removed and the new ones added.
export async function applyPlan(tasks, from) {
  const now = Date.now(), old = (await listTasks()).filter((t) => replaceable(t, from));
  const recs = tasks.map((t) => ({ id: newId(), ...taskClean(t), goalId: t.goalId || '', origin: 'plan', status: 'todo', doneAt: null, movedFrom: null, createdAt: now, deletedAt: null }));
  await dbPutAcross([...old.map((t) => ['planTasks', { ...t, deletedAt: now, deletedBy: 'plan' }]), ...recs.map((r) => ['planTasks', r])]);
  return { removed: old.length, added: recs.length };
}
// The student approved moving missed tasks. Nothing else about the task changes.
export async function applyMoves(moves) {
  const out = [];
  for (const m of moves) { const t = await getTask(m.taskId); if (!t) continue; out.push(['planTasks', { ...t, date: m.date, start: m.start, end: m.end, movedFrom: t.movedFrom || t.date }]); }
  if (out.length) await dbPutAcross(out); return out.length;
}
export async function logPomodoro({ taskId = '', minutes }) { const r = { id: newId(), taskId, minutes: Math.max(1, Math.round(minutes)), at: Date.now() }; await dbPut('pomodoroLog', r); return r; }
export async function listPomodoro() { return (await dbGetAll('pomodoroLog')).sort((a, b) => b.at - a.at); }

// ------------------------------------------------------------------ inputs for the plan
// For each chapter of a subject: how many flashcards are in Box 1 and the latest test score. Only the student's own data.
export async function chapterSignals(subjectId) {
  const out = new Map(), attempts = (await listExamAttempts()).filter((a) => a.status === 'done' && a.subjectId === subjectId);
  const latest = new Map(); for (const a of attempts) for (const c of examResult(a).byChapter) if (c.key && !latest.has(c.key)) latest.set(c.key, c.pct);   // newest attempt first
  for (const ch of await listChapters(subjectId)) { const b = await boxCounts({ chapterId: ch.id }); out.set(ch.id, { boxFrac: b.total ? b[1] / b.total : 0, scorePct: latest.has(ch.id) ? latest.get(ch.id) : null }); }
  return out;
}
export async function buildPlanInputs(today = plDateKey()) {
  const [config, timetable, goals] = await Promise.all([getPlanConfig(), listTimetable(), listGoals({ upcomingFrom: plAddDays(today, 1) })]);
  const chapters = [];
  for (const sid of new Set(goals.map((g) => g.subjectId))) {
    const sig = await chapterSignals(sid);
    for (const ch of await listChapters(sid)) { const s = sig.get(ch.id) || {}; chapters.push({ id: ch.id, subjectId: sid, title: (ch.label ? ch.label + ' · ' : '') + ch.title, priority: config.priorities[ch.id] || 'medium', ...plChapterWeight({ priority: config.priorities[ch.id] || 'medium', boxFrac: s.boxFrac || 0, scorePct: s.scorePct ?? null }) }); }
  }
  return { today, goals, chapters, config, timetable };
}
export async function missedTasks(today = plDateKey(), nowMin = plNowMin()) { return (await listTasks()).filter((t) => plIsMissed(t, today, nowMin)); }
// What to tell the student on start-up and while the app is open.
export async function dueSummary(now = new Date()) {
  const today = plDateKey(now), nm = plNowMin(now), tasks = await listTasks({ from: today, to: today }), missed = await missedTasks(today, nm);
  const next = tasks.filter((t) => t.status === 'todo' && plToMin(t.start) >= nm && plToMin(t.start) - nm <= 15)[0] || null;
  const exams = (await listGoals({ upcomingFrom: today })).filter((g) => plDaysBetween(today, g.date) <= 7);
  return { today, todo: tasks.filter((t) => t.status === 'todo' && plToMin(t.end) > nm), missed, next, exams, total: tasks.length };
}
