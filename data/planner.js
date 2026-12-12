// Study Planner: the student's own plan. Nothing is generated or scheduled automatically.
// Sessions are never hard-deleted by the planner screens: done and skipped sessions stay as history, and removing is a soft delete.
import { dbGet, dbGetAll, dbPut, newId } from './db.js';
import { listCards } from './flashcards.js';
import { listExamAttempts } from './exams.js';

export const TASK_TYPES = { cards: 'Revise flashcards', notes: 'Read notes', questions: 'Practise questions', test: 'Take a test', other: 'Other' };
export const TASK_LINKS = { cards: '#/flashcards/revise', notes: '#/notes', questions: '#/questions', test: '#/exams' };
const pad = (n) => String(n).padStart(2, '0');
export const dateStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseDate(s); d.setDate(d.getDate() + n); return dateStr(d); };
export const weekStart = (s) => { const d = parseDate(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return dateStr(d); }; // weeks start on Monday
export const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 86400000);
export const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && dateStr(parseDate(s)) === s;
const alive = (r) => r && !r.deletedAt;
const cap = (v, n) => String(v ?? '').trim().slice(0, n);

// ---------------------------------------------------------------- sessions
export async function createSession(f) {
  const minutes = Number(f.minutes), time = cap(f.plannedTime, 5);
  if (!f.subjectId) throw new Error('Choose a subject.');
  if (!f.chapterId) throw new Error('Choose a chapter.');
  if (!TASK_TYPES[f.taskType]) throw new Error('Choose what you will do.');
  if (!validDate(f.plannedDate)) throw new Error('Choose a date.');
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('The time must look like 16:30, or be left empty.');
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 600) throw new Error('Minutes must be a whole number from 5 to 600.');
  const now = Date.now();
  const s = { id: newId(), subjectId: f.subjectId, chapterId: f.chapterId, topicId: f.topicId || '', taskType: f.taskType, plannedDate: f.plannedDate, plannedTime: time, minutes, note: cap(f.note, 300),
    status: 'planned', doneAt: null, doneDate: '', minutesStudied: null, movedFrom: [], createdAt: now, updatedAt: now, deletedAt: null };
  await dbPut('studySessions', s); return s;
}
export const getSession = async (id) => { const s = await dbGet('studySessions', id); return alive(s) ? s : null; };
export async function listSessions({ from = '', to = '', status = '' } = {}) {
  return (await dbGetAll('studySessions')).filter(alive).filter((s) => (!from || s.plannedDate >= from) && (!to || s.plannedDate <= to) && (!status || s.status === status))
    .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate) || (a.plannedTime || '99').localeCompare(b.plannedTime || '99') || a.createdAt - b.createdAt);
}
async function change(id, fn) { const s = await getSession(id); if (!s) throw new Error('This session was not found.'); fn(s); s.updatedAt = Date.now(); await dbPut('studySessions', s); return s; }
// Marking a session done records the minutes actually studied, so Progress and Reports can use them later.
export const markDone = (id, minutesStudied, now = Date.now()) => change(id, (s) => {
  const m = Number(minutesStudied);
  if (!Number.isFinite(m) || m < 1 || m > 1000) throw new Error('Enter the minutes you studied, from 1 to 1000.');
  s.status = 'done'; s.doneAt = now; s.doneDate = dateStr(new Date(now)); s.minutesStudied = Math.round(m);
});
export const markSkipped = (id) => change(id, (s) => { s.status = 'skipped'; s.doneAt = null; s.doneDate = ''; s.minutesStudied = null; });
export const reopenSession = (id) => change(id, (s) => { s.status = 'planned'; s.doneAt = null; s.doneDate = ''; s.minutesStudied = null; });
export const moveSession = (id, date) => change(id, (s) => {
  if (!validDate(date)) throw new Error('Choose a date.');
  if (s.status !== 'planned') throw new Error('Only a planned session can be moved.');
  if (date !== s.plannedDate) { s.movedFrom = [...(s.movedFrom || []), s.plannedDate]; s.plannedDate = date; }
});
export const removeSession = (id) => change(id, (s) => { s.deletedAt = Date.now(); });
export async function minutesStudied(from, to) {
  return (await listSessions({ status: 'done' })).filter((s) => s.doneDate >= from && s.doneDate <= to).reduce((t, s) => t + (s.minutesStudied || 0), 0);
}

// ---------------------------------------------------------------- exam dates (a reminder only: they never change the plan)
export async function createExamDate({ subjectId, date, label = '' }) {
  if (!subjectId) throw new Error('Choose a subject.');
  if (!validDate(date)) throw new Error('Choose the exam date.');
  const lab = cap(label, 100);
  if ((await listExamDates()).some((x) => x.subjectId === subjectId && x.date === date)) throw new Error('This exam date is already in your list.');
  const e = { id: newId(), subjectId, date, label: lab, createdAt: Date.now(), deletedAt: null };
  await dbPut('examDates', e); return e;
}
export async function listExamDates() { return (await dbGetAll('examDates')).filter(alive).sort((a, b) => a.date.localeCompare(b.date)); }
export async function removeExamDate(id) { const e = await dbGet('examDates', id); if (alive(e)) await dbPut('examDates', { ...e, deletedAt: Date.now() }); }
export async function upcomingExams(today, n = 3) { return (await listExamDates()).filter((e) => e.date >= today).slice(0, n); }
export const countdown = (date, today) => { const d = daysBetween(today, date); return d === 0 ? 'today' : d === 1 ? 'tomorrow' : d > 0 ? `in ${d} days` : `${-d} day${d === -1 ? '' : 's'} ago`; };

// ---------------------------------------------------------------- suggestions (only when the student presses the button; built only from their own data)
export async function suggestChapters(limit = 5) {
  const per = new Map(); const get = (chapterId, subjectId) => { if (!per.has(chapterId)) per.set(chapterId, { chapterId, subjectId, box1: 0, lost: 0 }); return per.get(chapterId); };
  for (const c of await listCards()) if (c.box === 1 && c.chapterId) get(c.chapterId, c.subjectId).box1++;
  const latest = new Map(); // the most recent marked attempt of each test, so retakes are not counted twice
  for (const a of (await listExamAttempts()).filter((x) => x.status === 'marked' && x.result)) if (!latest.has(a.examId) || latest.get(a.examId).startedAt < a.startedAt) latest.set(a.examId, a);
  for (const a of latest.values()) for (const it of a.items) {
    const m = a.marks[it.id], max = it.marks > 0 ? it.marks : 1, lost = max - (m ? m.awarded : 0);
    if (lost > 0 && it.chapterId) get(it.chapterId, it.subjectId).lost += lost;
  }
  return [...per.values()].filter((x) => x.box1 + x.lost > 0).sort((a, b) => (b.box1 + b.lost) - (a.box1 + a.lost)).slice(0, limit);
}
