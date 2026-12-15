// Phase 10: progress, mastery, streaks, points, badges, weekly report and search. Pure functions: no storage, no screens.
// Everything here is worked out from the permanent history (attempts, tests, answers, tasks), so nothing new is stored
// and nothing can be lost. Points and badges are re-counted every time they are shown.
import { plDateKey } from './plan-calc.js';

export const MASTERY_MIN_CARDS = 5;   // fewer cards than this: no percentage is shown
export const WEAK_BELOW = 40;         // a chapter under this mastery is "weak"

// Chapter mastery (approved formula): (Box 3 cards x 1 + Box 2 cards x 0.5 + Box 1 cards x 0) / all active cards.
export function masteryOf(cards) {
  let b1 = 0, b2 = 0, b3 = 0;
  for (const c of cards) { if (c.box === 1) b1++; else if (c.box === 2) b2++; else if (c.box === 3) b3++; }
  const total = b1 + b2 + b3;
  const enough = total >= MASTERY_MIN_CARDS;
  const raw = total ? ((b3 + 0.5 * b2) / total) * 100 : 0;
  return { total, b1, b2, b3, enough, raw, pct: enough ? Math.round(raw) : null, weak: enough && raw < WEAK_BELOW };
}

export const dayKeyOf = (ts) => plDateKey(new Date(ts));
export function addDays(key, n) { const [y, m, d] = key.split('-').map(Number); return plDateKey(new Date(y, m - 1, d + n)); }

// A streak is a run of days in a row with revision. If today has none yet, a streak that ended yesterday is still alive.
export function streaks(days, today) {
  const set = days instanceof Set ? days : new Set(days);
  let current = 0, k = set.has(today) ? today : addDays(today, -1);
  while (set.has(k)) { current++; k = addDays(k, -1); }
  let best = 0, run = 0, prev = null;
  for (const d of [...set].sort()) { run = prev && addDays(prev, 1) === d ? run + 1 : 1; if (run > best) best = run; prev = d; }
  return { current, best, activeToday: set.has(today) };
}

const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);

export const POINT_RULES = [
  ['A flashcard answered correctly', 2], ['A flashcard answered incorrectly', 1], ['A written answer saved in the Question Bank', 3],
  ['A test finished', 10], ['A planner task marked done', 5], ['Every 5 minutes of a finished focus session', 1],
];

export function calcPoints(d) {
  const a = d.attempts;
  const right = a.filter((x) => x.correct).length, wrong = a.length - right;
  const tests = d.examAttempts.filter((e) => e.status === 'done').length;
  const tasks = d.tasks.filter((t) => t.status === 'done').length;
  const focus = d.pomodoro.reduce((s, p) => s + Math.floor((p.minutes || 0) / 5), 0);
  return right * 2 + wrong + d.questionAnswers.length * 3 + tests * 10 + tasks * 5 + focus;
}

export const BADGE_DEFS = [
  { id: 'first-answer', title: 'First step', how: 'Answer your first flashcard', need: (s) => [s.answers, 1] },
  { id: 'answers-100', title: '100 answers', how: 'Answer 100 flashcards', need: (s) => [s.answers, 100] },
  { id: 'answers-500', title: '500 answers', how: 'Answer 500 flashcards', need: (s) => [s.answers, 500] },
  { id: 'streak-3', title: '3-day streak', how: 'Revise 3 days in a row', need: (s) => [s.bestStreak, 3] },
  { id: 'streak-7', title: '7-day streak', how: 'Revise 7 days in a row', need: (s) => [s.bestStreak, 7] },
  { id: 'streak-30', title: '30-day streak', how: 'Revise 30 days in a row', need: (s) => [s.bestStreak, 30] },
  { id: 'box-3', title: 'Reached Box 3', how: 'Move any card into Box 3', need: (s) => [s.reachedBox3, 1] },
  { id: 'sharp', title: 'Sharp memory', how: 'Answer at least 50 flashcards with 80% or more correct', need: (s) => [s.answers >= 50 && s.accuracy >= 80 ? 1 : 0, 1] },
  { id: 'first-test', title: 'First test', how: 'Finish one test in Examination Mode', need: (s) => [s.tests, 1] },
  { id: 'tests-5', title: 'Five tests', how: 'Finish 5 tests', need: (s) => [s.tests, 5] },
  { id: 'first-written', title: 'Pen to paper', how: 'Save one written answer in the Question Bank', need: (s) => [s.writtenAnswers, 1] },
  { id: 'first-task', title: 'On plan', how: 'Mark one planner task done', need: (s) => [s.tasksDone, 1] },
  { id: 'focus-60', title: 'One hour of focus', how: 'Finish 60 minutes of focus sessions', need: (s) => [s.focusMin, 60] },
];

export function calcBadges(s) {
  return BADGE_DEFS.map((b) => { const [have, goal] = b.need(s); return { id: b.id, title: b.title, how: b.how, earned: have >= goal, have: Math.min(have, goal), goal }; });
}

function weekStats(d, from, to) {   // from and to are day keys, both included
  const inR = (ts) => { const k = dayKeyOf(ts); return k >= from && k <= to; };
  const att = d.attempts.filter((a) => inR(a.at));
  const days = new Set([...att.map((a) => dayKeyOf(a.at)), ...d.examAttempts.filter((e) => e.status === 'done' && e.finishedAt && inR(e.finishedAt)).map((e) => dayKeyOf(e.finishedAt)), ...d.questionAnswers.filter((q) => inR(q.createdAt)).map((q) => dayKeyOf(q.createdAt))]);
  const right = att.filter((a) => a.correct).length;
  return {
    from, to, answers: att.length, correct: right, accuracy: pct(right, att.length), activeDays: days.size,
    movedUp: att.filter((a) => a.boxAfter > a.boxBefore).length, movedDown: att.filter((a) => a.boxAfter < a.boxBefore).length,
    tests: d.examAttempts.filter((e) => e.status === 'done' && e.finishedAt && inR(e.finishedAt)).length,
    writtenAnswers: d.questionAnswers.filter((q) => inR(q.createdAt)).length,
    tasksDone: d.tasks.filter((t) => t.status === 'done' && t.doneAt && inR(t.doneAt)).length,
    focusMin: d.pomodoro.filter((p) => inR(p.at)).reduce((s, p) => s + (p.minutes || 0), 0),
    cardsCreated: d.cards.filter((c) => c.createdAt && inR(c.createdAt)).length,
    att,
  };
}

export function weeklyReport(d, today) {
  const cur = weekStats(d, addDays(today, -6), today), prev = weekStats(d, addDays(today, -13), addDays(today, -7));
  const byCh = new Map();
  for (const a of cur.att) { const g = byCh.get(a.chapterId) || { chapterId: a.chapterId, n: 0, ok: 0 }; g.n++; if (a.correct) g.ok++; byCh.set(a.chapterId, g); }
  const weakest = [...byCh.values()].filter((g) => g.n >= 3).map((g) => ({ ...g, accuracy: pct(g.ok, g.n) })).sort((x, y) => x.accuracy - y.accuracy || y.n - x.n)[0] || null;
  const strip = ({ att, ...rest }) => rest;
  return { current: strip(cur), previous: strip(prev), weakestChapter: weakest };
}

// d: { subjects, chapters, cards (active, not deleted), attempts, examAttempts, questionAnswers, tasks, pomodoro }
export function buildProgress(d, today) {
  const days = new Set([...d.attempts.map((a) => dayKeyOf(a.at)), ...d.examAttempts.filter((e) => e.status === 'done' && e.finishedAt).map((e) => dayKeyOf(e.finishedAt)), ...d.questionAnswers.map((q) => dayKeyOf(q.createdAt))]);
  const st = streaks(days, today);
  const right = d.attempts.filter((a) => a.correct).length;
  const stats = {
    answers: d.attempts.length, accuracy: pct(right, d.attempts.length) ?? 0, bestStreak: st.best,
    reachedBox3: d.attempts.some((a) => a.boxAfter === 3) ? 1 : 0, tests: d.examAttempts.filter((e) => e.status === 'done').length,
    writtenAnswers: d.questionAnswers.length, tasksDone: d.tasks.filter((t) => t.status === 'done').length,
    focusMin: d.pomodoro.reduce((s, p) => s + (p.minutes || 0), 0),
  };
  const chTitle = new Map(d.chapters.map((c) => [c.id, (c.label ? c.label + ' · ' : '') + c.title]));
  const subjName = new Map(d.subjects.map((s) => [s.id, s]));
  const byChapter = new Map();
  for (const c of d.cards) { if (!byChapter.has(c.chapterId)) byChapter.set(c.chapterId, []); byChapter.get(c.chapterId).push(c); }
  const attByCh = new Map();
  for (const a of d.attempts) { const g = attByCh.get(a.chapterId) || { n: 0, ok: 0 }; g.n++; if (a.correct) g.ok++; attByCh.set(a.chapterId, g); }
  const chapters = [...byChapter.entries()].map(([id, cs]) => {
    const m = masteryOf(cs), g = attByCh.get(id) || { n: 0, ok: 0 }, subjectId = cs[0].subjectId;
    return { chapterId: id, title: chTitle.get(id) || 'A chapter', subjectId, subjectName: subjName.get(subjectId)?.name || '', ...m, answers: g.n, accuracy: pct(g.ok, g.n) };
  }).sort((a, b) => (a.subjectName.localeCompare(b.subjectName)) || a.title.localeCompare(b.title, undefined, { numeric: true }));
  const weak = chapters.filter((c) => c.weak).sort((a, b) => a.raw - b.raw);
  const subjects = [...new Set([...d.cards.map((c) => c.subjectId), ...d.attempts.map((a) => a.subjectId), ...d.examAttempts.map((e) => e.subjectId)].filter(Boolean))].map((sid) => {
    const cs = d.cards.filter((c) => c.subjectId === sid), at = d.attempts.filter((a) => a.subjectId === sid), ts = d.examAttempts.filter((e) => e.subjectId === sid && e.status === 'done' && e.totalMarks > 0);
    return { subjectId: sid, name: subjName.get(sid)?.name || 'A subject', classLevel: subjName.get(sid)?.classLevel || '', ...masteryOf(cs), cards: cs.length, answers: at.length, accuracy: pct(at.filter((a) => a.correct).length, at.length), tests: ts.length, testAverage: ts.length ? Math.round(ts.reduce((s, e) => s + (e.score / e.totalMarks) * 100, 0) / ts.length) : null };
  }).sort((a, b) => a.name.localeCompare(b.name) || String(a.classLevel).localeCompare(String(b.classLevel)));
  const badges = calcBadges(stats);
  return { today, streak: st, points: calcPoints(d), overall: masteryOf(d.cards), chapters, weak, subjects, badges, earned: badges.filter((b) => b.earned).length, week: weeklyReport(d, today), stats };
}

// ---------------------------------------------------------------- search
const norm = (s) => String(s ?? '').toLowerCase();
export function searchItems(items, query, limit = 60) {
  const toks = norm(query).split(/\s+/).filter(Boolean);
  if (!toks.length) return [];
  const out = [];
  for (const it of items) {
    const title = norm(it.title), body = norm(it.text), hay = title + ' ' + body;
    if (!toks.every((t) => hay.includes(t))) continue;
    const score = toks.reduce((s, t) => s + (title.includes(t) ? 3 : 0) + (body.includes(t) ? 1 : 0), 0);
    out.push({ ...it, score, snippet: snippetOf(it.text, toks) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}
export function snippetOf(text, toks) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim(), low = t.toLowerCase();
  let at = -1; for (const k of toks) { const i = low.indexOf(k); if (i >= 0 && (at < 0 || i < at)) at = i; }
  if (at < 0) return t.slice(0, 120);
  const start = Math.max(0, at - 40), end = Math.min(t.length, at + 100);
  return (start ? '…' : '') + t.slice(start, end) + (end < t.length ? '…' : '');
}
export function noteSearchText(note) {
  return (note.blocks || []).map((b) => (b.type === 'text' ? b.text : b.type === 'image' ? b.caption : '')).filter(Boolean).join(' ');
}
