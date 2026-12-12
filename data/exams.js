// Examination Mode: saved tests and papers, timed attempts, the student's own marking, results and comparison.
// Nothing is invented here. Items are copies (snapshots) of the student's own flashcards or Question Bank questions, so an old
// attempt stays readable even if a card or question is edited or deleted later. Attempts are history: never overwritten once marked.
import { dbGet, dbGetAll, dbPut, newId } from './db.js';
import { listCards, recordAttempt } from './flashcards.js';
import { shuffle } from './leitner.js';

export const VERIFIED_KINDS = ['ncert', 'cbse'];
const cap = (v, n) => String(v ?? '').trim().slice(0, n);

// ---------------------------------------------------------------- items
export const cardItem = (c) => ({ id: c.id, kind: 'card', subjectId: c.subjectId, chapterId: c.chapterId, type: 'card', marks: 1, text: c.question, official: '', cardAnswer: c.answer || '', sourceKind: '', sourceNote: '', section: '' });
export const questionItem = (q, section = '') => ({ id: q.id, kind: 'question', subjectId: q.subjectId, chapterId: q.chapterId, type: q.type, marks: q.marks, text: q.text, official: q.officialAnswer || '', cardAnswer: '', sourceKind: q.sourceKind, sourceNote: q.sourceNote, section });
export const maxMarks = (item) => (item.marks && item.marks > 0 ? item.marks : 1);

// A paper is Verified only when every question has an NCERT or official CBSE source, the student ticked that they checked it
// against the printed paper, and they named the paper. Otherwise it is a practice paper.
export function paperStatus(items, checked, name) {
  const n = cap(name, 200);
  const unverifiedSource = items.filter((i) => !VERIFIED_KINDS.includes(i.sourceKind)).length;
  const verified = items.length > 0 && unverifiedSource === 0 && !!checked && n.length >= 3;
  const why = verified ? '' : !items.length ? 'No questions yet.'
    : unverifiedSource ? `${unverifiedSource} question${unverifiedSource === 1 ? ' has' : 's have'} a source that is not NCERT or official CBSE.`
    : !checked ? 'Tick that you checked it against the printed paper.' : 'Name the paper you checked it against.';
  return { verified, why, name: n };
}

// ---------------------------------------------------------------- building
export async function buildCardItems({ chapterIds = [], subjectId = '', boxes = [1, 2, 3], count = 10, rng = Math.random }) {
  const wanted = new Set(chapterIds), box = new Set(boxes.map(Number));
  let cards = await listCards(subjectId ? { subjectId } : {});
  cards = cards.filter((c) => [1, 2, 3].includes(c.box) && box.has(c.box) && (!wanted.size || wanted.has(c.chapterId)) && String(c.question || '').trim());
  return { available: cards.length, items: shuffle(cards, rng).slice(0, Math.max(1, count)).map(cardItem) };
}
export async function createExam({ kind, title, subjectId = '', durationMin, items, isPaper = false, verification = null, sections = [] }) {
  if (!items.length) throw new Error('Choose at least one question.');
  const d = Number(durationMin);
  if (!Number.isFinite(d) || d < 1 || d > 600) throw new Error('Set the time between 1 and 600 minutes.');
  const e = { id: newId(), kind, title: cap(title, 200) || 'Untitled test', subjectId, durationMin: Math.round(d), items, isPaper: !!isPaper, verification, sections, createdAt: Date.now() };
  await dbPut('examTests', e); return e;
}
export const getExam = (id) => dbGet('examTests', id);
export async function listExams() { return (await dbGetAll('examTests')).sort((a, b) => b.createdAt - a.createdAt); }

// ---------------------------------------------------------------- attempts
export async function startAttempt(exam, now = Date.now()) {
  const a = {
    id: newId(), examId: exam.id, title: exam.title, kind: exam.kind, isPaper: exam.isPaper, verified: !!exam.verification?.verified,
    durationSec: exam.durationMin * 60, startedAt: now, endsAt: now + exam.durationMin * 60000, submittedAt: null, status: 'running',
    items: exam.items.map((i) => ({ ...i })), answers: {}, flags: {}, marks: {}, current: 0, leitnerApplied: false, result: null, markedAt: null,
  };
  await dbPut('examAttempts', a); return a;
}
export const getExamAttempt = (id) => dbGet('examAttempts', id);
export const saveAttemptState = (a) => dbPut('examAttempts', a);
export async function listExamAttempts(examId) { return (await dbGetAll('examAttempts')).filter((a) => !examId || a.examId === examId).sort((x, y) => y.startedAt - x.startedAt); }
export const remainingMs = (a, now = Date.now()) => Math.max(0, a.endsAt - now);
// The clock is absolute (endsAt), so leaving the page does not pause it. Time taken never exceeds the time allowed.
export async function submitAttempt(a, now = Date.now()) {
  if (a.status !== 'running') return a;
  a.status = 'submitted'; a.submittedAt = Math.min(now, a.endsAt); await dbPut('examAttempts', a); return a;
}
export function setMark(a, itemId, awarded) {
  const item = a.items.find((i) => i.id === itemId); if (!item) return;
  const max = maxMarks(item), n = Math.min(max, Math.max(0, Math.round(Number(awarded) * 2) / 2));
  a.marks[itemId] = { awarded: n, max, basis: item.official ? 'official' : 'self' };
}

// ---------------------------------------------------------------- result
export function computeResult(a) {
  let got = 0, total = 0, notMarked = 0, official = 0, self = 0;
  const chap = {}, type = {}, lost = [];
  for (const i of a.items) {
    const max = maxMarks(i), m = a.marks[i.id];
    total += max;
    if (!m) { notMarked++; } else { got += m.awarded; if (m.basis === 'official') official++; else self++; }
    const aw = m ? m.awarded : 0;
    (chap[i.chapterId] ||= { got: 0, max: 0 }); chap[i.chapterId].got += aw; chap[i.chapterId].max += max;
    (type[i.type] ||= { got: 0, max: 0 }); type[i.type].got += aw; type[i.type].max += max;
    if (aw < max) lost.push({ id: i.id, text: i.text, chapterId: i.chapterId, got: aw, max, marked: !!m, basis: m?.basis || '' });
  }
  const basis = !official && !self ? 'none' : official && !self ? 'official' : self && !official ? 'self' : 'mixed';
  return { got, total, pct: total ? Math.round((got / total) * 1000) / 10 : 0, chap, type, lost, notMarked, official, self, basis, timeSec: a.submittedAt ? Math.round((a.submittedAt - a.startedAt) / 1000) : 0 };
}
export const basisLabel = (r) => ({
  official: 'Marked against the scheme saved from the source',
  self: 'Self-marked (no scheme was saved)',
  mixed: `${r.official} marked against a saved scheme, ${r.self} self-marked`,
  none: 'Not marked',
}[r.basis]);

// Marks are final once the student finishes. Flashcard tests then move the cards by the existing Leitner rules, exactly once.
export async function finishMarking(a, now = Date.now()) {
  if (a.status === 'marked') return a;
  a.result = computeResult(a);
  if (a.kind === 'cards' && !a.leitnerApplied) {
    for (const i of a.items) {
      const m = a.marks[i.id]; if (!m) continue; // an unmarked card is left where it is
      try { await recordAttempt(i.id, m.awarded >= 1, { mode: 'exam', sessionId: a.id }); } catch (e) { /* the card was deleted since: skip it */ }
    }
    a.leitnerApplied = true;
  }
  a.status = 'marked'; a.markedAt = now; await dbPut('examAttempts', a); return a;
}

// Two attempts at the same test or paper: score, time and which chapters improved.
export function compareAttempts(older, newer) {
  const ra = older.result || computeResult(older), rb = newer.result || computeResult(newer);
  const ids = [...new Set([...Object.keys(ra.chap), ...Object.keys(rb.chap)])];
  const pc = (c) => (c && c.max ? Math.round((c.got / c.max) * 1000) / 10 : null);
  return {
    pctA: ra.pct, pctB: rb.pct, timeA: ra.timeSec, timeB: rb.timeSec,
    chapters: ids.map((id) => { const x = pc(ra.chap[id]), y = pc(rb.chap[id]); return { id, a: x, b: y, diff: x !== null && y !== null ? Math.round((y - x) * 10) / 10 : null }; }),
  };
}
