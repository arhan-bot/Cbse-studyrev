// Question Bank and answer attempts. Questions are never made up here: every question carries the source it came from
// (NCERT, official CBSE, or a bank the student uploaded) and cannot be saved without it. Deletes are soft.
// Attempts are history: a new attempt is always a new record, and an old one is never overwritten (feedback can only be added to it).
import { dbGet, dbGetAll, dbPut, dbPutAcross, dbGetByIndex, newId } from './db.js';
import { announceDelete } from './recycle.js';

export const Q_TYPES = { mcq: 'Multiple choice', short: 'Short answer', long: 'Long answer', case: 'Case-based' };
export const Q_SOURCES = { ncert: 'NCERT', cbse: 'Official CBSE', upload: 'A question bank I uploaded' };
export const MAX_Q_TEXT = 4000, MAX_Q_ANSWER = 6000, MAX_MARKS = 100;
const qAlive = (q) => q && !q.deletedAt;
const qText = (v, max) => String(v ?? '').trim().slice(0, max);

function qValidate(q) {
  if (!q.subjectId) throw new Error('Choose a subject.');
  if (!q.chapterId) throw new Error('Choose a chapter.');
  if (!q.text) throw new Error('Write the question.');
  if (!Q_TYPES[q.type]) throw new Error('Choose the type of question.');
  if (!Q_SOURCES[q.sourceKind]) throw new Error('Choose where this question comes from: NCERT, official CBSE, or a bank you uploaded.');
  if (q.sourceNote.length < 3) throw new Error('Say exactly where this question comes from, for example “NCERT Class 11 Economics, Chapter 3, Exercise 4”.');
  if (q.marks !== null && !(Number.isFinite(q.marks) && q.marks > 0 && q.marks <= MAX_MARKS)) throw new Error(`Marks must be a number from 1 to ${MAX_MARKS}, or left empty.`);
}
function qBuild(f, now = Date.now()) {
  const m = String(f.marks ?? '').trim();
  const q = {
    id: newId(), subjectId: f.subjectId || '', chapterId: f.chapterId || '', topicId: f.topicId || '',
    type: f.type || 'short', marks: m === '' ? null : Number(m), text: qText(f.text, MAX_Q_TEXT),
    sourceKind: f.sourceKind || '', sourceNote: qText(f.sourceNote, 300), officialAnswer: qText(f.officialAnswer, MAX_Q_ANSWER),
    bookmarked: false, createdAt: now, updatedAt: now, deletedAt: null,
  };
  qValidate(q); return q;
}
export async function createQuestion(fields) { const q = qBuild(fields); await dbPut('questions', q); return q; }
// Saves many at once (for example from a Question/Answer table). Nothing is saved if one is invalid.
export async function createQuestions(list) { const rows = list.map((f) => qBuild(f)); if (!rows.length) return rows; await dbPutAcross(rows.map((r) => ['questions', r])); return rows; }
export async function getQuestion(id) { const q = await dbGet('questions', id); return qAlive(q) ? q : null; }
const Q_EDITABLE = ['subjectId', 'chapterId', 'topicId', 'type', 'marks', 'text', 'sourceKind', 'sourceNote', 'officialAnswer'];
export async function updateQuestion(id, fields) {
  const stored = await dbGet('questions', id);
  if (!qAlive(stored)) throw new Error('This question was not found.');
  const merged = { ...stored };
  for (const k of Q_EDITABLE) if (k in fields) {
    if (k === 'marks') { const m = String(fields.marks ?? '').trim(); merged.marks = m === '' ? null : Number(m); }
    else merged[k] = qText(fields[k], k === 'text' ? MAX_Q_TEXT : k === 'officialAnswer' ? MAX_Q_ANSWER : k === 'sourceNote' ? 300 : 100);
  }
  qValidate(merged); merged.updatedAt = Date.now();
  await dbPut('questions', merged); return merged;
}
export async function setBookmark(id, on) {
  const q = await dbGet('questions', id); if (!qAlive(q)) return null;
  const n = { ...q, bookmarked: !!on, updatedAt: Date.now() }; await dbPut('questions', n); return n;
}
export async function softDeleteQuestion(id) { const q = await dbGet('questions', id); if (!q || q.deletedAt) return; await dbPut('questions', { ...q, deletedAt: Date.now() }); announceDelete('questions', id); }

// filter: subjectId, chapterId, sourceKind, type, marks, bookmarked, status ('answered' | 'unanswered'), search
export async function listQuestions(f = {}) {
  const s = String(f.search || '').trim().toLowerCase();
  let answered = null;
  if (f.status === 'answered' || f.status === 'unanswered') answered = new Set((await dbGetAll('questionAnswers')).map((a) => a.questionId));
  return (await dbGetAll('questions')).filter(qAlive).filter((q) =>
    (!f.subjectId || q.subjectId === f.subjectId) && (!f.chapterId || q.chapterId === f.chapterId) && (!f.sourceKind || q.sourceKind === f.sourceKind)
    && (!f.type || q.type === f.type) && (!f.marks || String(q.marks) === String(f.marks)) && (!f.bookmarked || q.bookmarked)
    && (!answered || (f.status === 'answered') === answered.has(q.id))
    && (!s || (q.text + ' ' + q.sourceNote).toLowerCase().includes(s))).sort((a, b) => b.createdAt - a.createdAt);
}
// Questions already in the bank for a chapter (same wording), so a re-import does not add them twice.
export async function questionTextKeys(chapterId) { return new Set((await listQuestions({ chapterId })).map((q) => qKey(q.text))); }
export const qKey = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

// ---------------------------------------------------------------- attempts
export async function saveAttempt({ questionId, text, via = 'typed', image = '', ocrConfidence = null }) {
  const t = qText(text, 6000);
  if (!t && !image) throw new Error('Write your answer first.');
  const a = { id: newId(), questionId, text: t, via: via === 'photo' ? 'photo' : 'typed', image: image || '', ocrConfidence, createdAt: Date.now(), feedback: null };
  await dbPut('questionAnswers', a); return a;
}
export async function getAttempt(id) { return dbGet('questionAnswers', id); }
export async function attemptsFor(questionId) { return (await dbGetByIndex('questionAnswers', 'byQuestion', questionId)).sort((a, b) => b.createdAt - a.createdAt); }
export async function listAttempts() { return (await dbGetAll('questionAnswers')).sort((a, b) => b.createdAt - a.createdAt); }
// Adds the indicative AI feedback to an attempt the student chose to keep. The answer itself is never changed.
export async function keepFeedback(id, feedback) {
  const a = await dbGet('questionAnswers', id); if (!a) throw new Error('This attempt was not found.');
  await dbPut('questionAnswers', { ...a, feedback: { ...feedback, at: Date.now() } }); return true;
}
