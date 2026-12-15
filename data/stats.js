// Phase 10: loads the study history and hands it to the pure calculations. Reads only; it never changes any record.
import { dbGetAll } from './db.js';
import { listNotes } from './notes.js';
import { listQuestions } from './questions.js';
import { listFormulas } from './formulas.js';
import { plDateKey } from './plan-calc.js';
import { buildProgress, searchItems, noteSearchText } from './stats-calc.js';

const stAlive = (r) => r && !r.deletedAt;

export async function loadProgress(today = plDateKey()) {
  const [subjects, chapters, cards, attempts, examAttempts, questionAnswers, tasks, pomodoro] = await Promise.all([
    dbGetAll('subjects'), dbGetAll('chapters'), dbGetAll('flashcards'), dbGetAll('attempts'), dbGetAll('examAttempts'),
    dbGetAll('questionAnswers'), dbGetAll('planTasks'), dbGetAll('pomodoroLog'),
  ]);
  return buildProgress({
    subjects: subjects.filter(stAlive), chapters: chapters.filter(stAlive),
    cards: cards.filter((c) => stAlive(c) && c.status === 'active'),
    attempts, examAttempts, questionAnswers, tasks: tasks.filter(stAlive), pomodoro,
  }, today);
}

// One search over cards, notes, questions, formulas and chapters.
export async function searchEverything(query) {
  const [cards, notes, questions, formulas, chapters] = await Promise.all([
    dbGetAll('flashcards'), listNotes(), listQuestions({}), listFormulas({}), dbGetAll('chapters'),
  ]);
  const items = [
    ...cards.filter(stAlive).map((c) => ({ kind: 'Flashcard', id: c.id, title: c.question, text: c.answer + ' ' + (c.explanation || ''), href: '#/flashcards/edit/' + encodeURIComponent(c.id) })),
    ...notes.map((n) => ({ kind: 'Note', id: n.id, title: n.title, text: noteSearchText(n), href: '#/notes/' + encodeURIComponent(n.id) })),
    ...questions.map((q) => ({ kind: 'Question', id: q.id, title: q.text, text: q.sourceNote || '', href: '#/questions' })),
    ...formulas.map((f) => ({ kind: 'Formula', id: f.id, title: f.name, text: f.formula + ' ' + (f.note || ''), href: '#/formulas/edit/' + encodeURIComponent(f.id) })),
    ...chapters.filter(stAlive).map((c) => ({ kind: 'Chapter', id: c.id, title: (c.label ? c.label + ' · ' : '') + c.title, text: '', href: '#/chapters/' + encodeURIComponent(c.subjectId) + '/' + encodeURIComponent(c.id) })),
  ];
  return searchItems(items, query);
}
