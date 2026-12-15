// Data health check (Phase 11). It only REPORTS. Nothing is changed unless the student chooses a fix.
import { dbGetAll, dbPut } from './db.js';
import { hasValidBox } from './leitner.js';
import { BLOCK_TYPES } from './notes.js';

const itAlive = (r) => r && !r.deletedAt;
const cut = (s, n = 70) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n) || '(no text)';

// d: raw lists of records. Pure, so every rule can be tested.
export function checkIntegrity(d, now = Date.now()) {
  const subj = new Set(d.subjects.map((r) => r.id)), chap = new Set(d.chapters.map((r) => r.id));
  const issues = [];
  const add = (id, title, detail, items, fix = null) => { if (items.length) issues.push({ id, title, detail, count: items.length, items: items.slice(0, 25), fix }); };
  const cards = d.flashcards.filter(itAlive), notes = d.notes.filter(itAlive), forms = d.formulas.filter(itAlive), qs = d.questions.filter(itAlive), tasks = d.planTasks.filter(itAlive);
  const cardItem = (c) => ({ label: cut(c.question), href: '#/flashcards/edit/' + encodeURIComponent(c.id), id: c.id });
  add('invalid-box', 'Flashcards with a damaged box number', 'Every card must be in Box 1, 2 or 3. These cards are left out of revision until fixed.', cards.filter((c) => !hasValidBox(c)).map(cardItem), { label: 'Move these cards to Box 1', action: 'box1' });
  add('card-empty', 'Flashcards missing a question or an answer', 'Open each card and fill in the missing text.', cards.filter((c) => !String(c.question ?? '').trim() || !String(c.answer ?? '').trim()).map(cardItem));
  const missing = (list, field, set) => list.filter((r) => r[field] && !set.has(r[field]));
  const where = (kind, list, mk) => {
    add('chapter-missing-' + kind, `${kind} filed under a chapter that no longer exists`, 'The item is safe. File it under another chapter when you next open it.', missing(list, 'chapterId', chap).map(mk));
    add('subject-missing-' + kind, `${kind} filed under a subject that no longer exists`, 'The item is safe. File it under another subject when you next open it.', missing(list, 'subjectId', subj).map(mk));
  };
  where('Flashcards', cards, cardItem);
  where('Notes', notes, (n) => ({ label: cut(n.title), href: '#/notes/' + encodeURIComponent(n.id), id: n.id }));
  where('Formulas', forms, (f) => ({ label: cut(f.name), href: '#/formulas/edit/' + encodeURIComponent(f.id), id: f.id }));
  where('Questions', qs, (q) => ({ label: cut(q.text), href: '#/questions', id: q.id }));
  where('Planner tasks', tasks, (t) => ({ label: cut(t.activity), href: '#/planner', id: t.id }));
  add('note-damaged', 'Notes with a damaged part', 'A block of the note could not be understood. Open the note to see what is still there.', notes.filter((n) => !Array.isArray(n.blocks) || n.blocks.some((b) => !b || !BLOCK_TYPES.includes(b.type))).map((n) => ({ label: cut(n.title), href: '#/notes/' + encodeURIComponent(n.id), id: n.id })));
  add('test-stuck', 'Tests that never finished', 'A test was started but never submitted, long after its time ran out. Its answers are kept.', d.examAttempts.filter((a) => a.status === 'running' && a.startedAt && now - a.startedAt > (a.durationSec || 0) * 1000 + 3600000).map((a) => ({ label: cut(a.title), href: '#/exams', id: a.id })));
  return {
    checkedAt: now,
    checked: { flashcards: cards.length, notes: notes.length, formulas: forms.length, questions: qs.length, tasks: tasks.length, tests: d.examAttempts.length },
    issues,
  };
}

export async function runIntegrityCheck(now = Date.now()) {
  const names = ['subjects', 'chapters', 'flashcards', 'notes', 'formulas', 'questions', 'planTasks', 'examAttempts'];
  const d = {};
  for (const n of names) d[n] = await dbGetAll(n);
  return checkIntegrity(d, now);
}

// The only automatic fix on offer: cards with a damaged box go back to Box 1 (the student confirms first).
export async function fixInvalidBoxes() {
  const bad = (await dbGetAll('flashcards')).filter((c) => itAlive(c) && !hasValidBox(c));
  for (const c of bad) await dbPut('flashcards', { ...c, box: 1, updatedAt: Date.now() });
  return bad.length;
}
