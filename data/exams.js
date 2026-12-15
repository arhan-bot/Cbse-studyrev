// Examination mode storage: papers the student builds from the Question Bank, and every test attempt.
// Attempts keep a copy of each question as it was, so history stays right if a card or question is edited or deleted later.
// A running attempt is saved as the student works. Attempts are never deleted.
import { dbGet, dbGetAll, dbPut, dbPutAcross, newId } from './db.js';
import { announceDelete } from './recycle.js';
import { getQuestion, listQuestions, Q_SOURCES } from './questions.js';
import { recordAttempt } from './flashcards.js';
import { examRemainingSec, examMarkValid, examResult } from './exam-calc.js';

const exText = (v, n) => String(v ?? '').trim().slice(0, n);
const paperAlive = (p) => p && !p.deletedAt;
const OFFICIAL_KINDS = ['ncert', 'cbse'];

// ---------------------------------------------------------------- papers
// verification: 'verified' | 'stale' (a question changed or vanished since) | 'unverified'
export function paperVerification(paper, questionMap) {
  if (!paper.verified) return { state: 'unverified' };
  const qs = paper.sections.flatMap((s) => s.questionIds).map((id) => questionMap.get(id));
  if (qs.some((q) => !q) || Math.max(0, ...qs.map((q) => q.updatedAt)) > paper.verifiedStamp || qs.some((q) => !OFFICIAL_KINDS.includes(q.sourceKind))) return { state: 'stale' };
  return { state: 'verified' };
}
function paperClean(f, now) {
  const sections = (Array.isArray(f.sections) ? f.sections : []).map((s) => ({ title: exText(s.title, 80), questionIds: [...new Set((s.questionIds || []).map(String))] }));
  const p = { title: exText(f.title, 120), subjectId: f.subjectId || '', durationMin: Number(f.durationMin), sections, paperSource: exText(f.paperSource, 200) };
  if (p.title.length < 2) throw new Error('Give the paper a name.');
  if (!p.subjectId) throw new Error('Choose a subject.');
  if (!Number.isInteger(p.durationMin) || p.durationMin < 1 || p.durationMin > 600) throw new Error('The time must be a whole number of minutes from 1 to 600.');
  if (!sections.length) throw new Error('Add at least one section.');
  if (sections.some((s) => s.title.length < 1)) throw new Error('Give every section a name.');
  if (sections.some((s) => !s.questionIds.length)) throw new Error('Every section needs at least one question.');
  const all = sections.flatMap((s) => s.questionIds);
  if (new Set(all).size !== all.length) throw new Error('A question can be in only one section.');
  if (all.length > 200) throw new Error('A paper can have at most 200 questions.');
  return p;
}
async function paperVerify(p, f, qs) {
  if (!f.verify) return { verified: false, verifiedStamp: 0, verifiedAt: null };
  if (p.paperSource.length < 3) throw new Error('To verify, say which paper this is (for example “CBSE Class 11 Economics Sample Paper 2025-26”).');
  if (!f.checkedAgainstPrinted) throw new Error('To verify, tick that you checked the questions against the printed paper.');
  if (qs.some((q) => !OFFICIAL_KINDS.includes(q.sourceKind))) throw new Error('A paper can be verified only when every question comes from NCERT or official CBSE material.');
  return { verified: true, verifiedStamp: Math.max(...qs.map((q) => q.updatedAt)), verifiedAt: Date.now() };
}
async function paperQuestions(p) {
  const out = [];
  for (const id of p.sections.flatMap((s) => s.questionIds)) { const q = await getQuestion(id); if (!q) throw new Error('A question in this paper was deleted. Remove it from the paper first.'); out.push(q); }
  return out;
}
export async function createPaper(f) {
  const now = Date.now(), p = paperClean(f, now); const qs = await paperQuestions(p);
  const rec = { id: newId(), ...p, ...(await paperVerify(p, f, qs)), createdAt: now, updatedAt: now, deletedAt: null };
  await dbPut('examPapers', rec); return rec;
}
export async function updatePaper(id, f) {
  const stored = await dbGet('examPapers', id); if (!paperAlive(stored)) throw new Error('This paper was not found.');
  const p = paperClean(f, Date.now()), qs = await paperQuestions(p);
  const rec = { ...stored, ...p, ...(await paperVerify(p, f, qs)), updatedAt: Date.now() };
  await dbPut('examPapers', rec); return rec;
}
export async function getPaper(id) { const p = await dbGet('examPapers', id); return paperAlive(p) ? p : null; }
export async function listPapers() { return (await dbGetAll('examPapers')).filter(paperAlive).sort((a, b) => b.updatedAt - a.updatedAt); }
export async function softDeletePaper(id) { const p = await dbGet('examPapers', id); if (!p || p.deletedAt) return; await dbPut('examPapers', { ...p, deletedAt: Date.now() }); announceDelete('examPapers', id); }
export async function questionMapAll() { return new Map((await listQuestions({})).map((q) => [q.id, q])); }

// ---------------------------------------------------------------- building a test
const blankItem = { answerText: '', answerImage: '', ocrConfidence: null, ocrChecked: null, flagged: false, awarded: null, markedBy: null, correct: null };
export const examCardItem = (c) => ({ key: 'c:' + c.id, type: 'card', refId: c.id, chapterId: c.chapterId, qtype: 'card', text: exText(c.question, 3000), officialAnswer: exText(c.answer, 3000), source: 'Your flashcard', section: '', marks: 1, marksUnknown: false, ...blankItem });
export const examQuestionItem = (q, section = '') => ({ key: 'q:' + q.id, type: 'question', refId: q.id, chapterId: q.chapterId, qtype: q.type, text: q.text, officialAnswer: q.officialAnswer || '', source: `${Q_SOURCES[q.sourceKind]} · ${q.sourceNote}`, section, marks: q.marks || 1, marksUnknown: !q.marks, ...blankItem });

export async function startExam({ kind, title, subjectId, durationMin, items, paper = null, verification = null }) {
  if (!items.length) throw new Error('There is nothing to put in this test.');
  if (!Number.isInteger(durationMin) || durationMin < 1 || durationMin > 600) throw new Error('The time must be a whole number of minutes from 1 to 600.');
  const a = { id: newId(), kind, title: exText(title, 120), subjectId, paperId: paper?.id || null, durationSec: durationMin * 60, startedAt: Date.now(), submittedAt: null, finishedAt: null, status: 'running',
    items, verification: verification ? { state: verification.state, source: paper?.paperSource || '' } : null, leitnerApplied: false, leitnerUpdated: 0 };
  await dbPut('examAttempts', a); return a;
}
export async function getExamAttempt(id) { return dbGet('examAttempts', id); }
export async function listExamAttempts() { return (await dbGetAll('examAttempts')).sort((a, b) => b.startedAt - a.startedAt); }

// ---------------------------------------------------------------- while the test runs
const ANSWER_FIELDS = ['answerText', 'answerImage', 'ocrConfidence', 'ocrChecked', 'flagged'];
export async function saveExamAnswers(id, changes) {   // changes: { [key]: { answerText?, answerImage?, ... } }
  const a = await dbGet('examAttempts', id); if (!a || a.status !== 'running') return false;
  for (const it of a.items) { const c = changes[it.key]; if (!c) continue; for (const k of ANSWER_FIELDS) if (k in c) it[k] = k === 'answerText' ? String(c[k] ?? '').slice(0, 6000) : c[k]; }
  await dbPut('examAttempts', a); return true;
}
// Ends the test (by the student or when the time runs out). Answers are frozen. Items with no answer get 0 straight away.
export async function submitExam(id, now = Date.now()) {
  const a = await dbGet('examAttempts', id); if (!a) throw new Error('This test was not found.');
  if (a.status !== 'running') return a;
  a.status = 'marking'; a.submittedAt = Math.min(now, a.startedAt + a.durationSec * 1000);
  for (const it of a.items) if (!it.answerText.trim() && !it.answerImage) { it.awarded = 0; it.markedBy = 'unanswered'; if (it.type === 'card') it.correct = false; }
  await dbPut('examAttempts', a); return a;
}

// ---------------------------------------------------------------- marking
// Questions: marks from 0 up. Cards: correct or not. Marked against the official answer when the source gave one, otherwise self-marked.
export async function markExamItem(id, key, value) {
  const a = await dbGet('examAttempts', id); if (!a || a.status !== 'marking') throw new Error('This test cannot be marked now.');
  const it = a.items.find((x) => x.key === key); if (!it || it.markedBy === 'unanswered') return a;
  if (it.type === 'card') { if (typeof value !== 'boolean') throw new Error('Choose right or wrong.'); it.correct = value; it.awarded = value ? 1 : 0; it.markedBy = 'self'; }
  else {
    if (value === null || value === '') { it.awarded = null; it.markedBy = null; }
    else { if (!examMarkValid(value, it.marks)) throw new Error(`Marks must be from 0 to ${it.marks}, in steps of half a mark.`); it.awarded = Number(value); it.markedBy = it.officialAnswer ? 'official' : 'self'; }
  }
  await dbPut('examAttempts', a); return a;
}
// Finishes marking. Flashcard tests then move the cards by the exact Leitner rules (once only).
export async function finishExam(id) {
  const a = await dbGet('examAttempts', id); if (!a) throw new Error('This test was not found.');
  if (a.status === 'done') return a;
  if (a.status !== 'marking') throw new Error('Finish the test first.');
  if (a.items.some((i) => !Number.isFinite(i.awarded))) throw new Error('Mark every question first.');
  a.status = 'done'; a.finishedAt = Date.now();
  const r = examResult(a); a.score = r.score; a.totalMarks = r.total;
  await dbPut('examAttempts', a);
  if (!a.leitnerApplied) {
    let updated = 0;
    for (const it of a.items) if (it.type === 'card') { try { await recordAttempt(it.refId, !!it.correct, { mode: 'exam', sessionId: a.id }); updated++; } catch { /* the card was deleted since */ } }
    a.leitnerApplied = true; a.leitnerUpdated = updated; await dbPut('examAttempts', a);
  }
  return a;
}
