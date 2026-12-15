// Examination mode: pure calculations (no storage, no screens) so every rule can be tested directly.

// Seconds left. The deadline is fixed when the test starts, so leaving the page does not stop the clock.
export const examRemainingSec = (a, now = Date.now()) => Math.max(0, Math.ceil((a.startedAt + a.durationSec * 1000 - now) / 1000));
export function examClock(sec) {
  const s = Math.max(0, Math.floor(sec)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60, two = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(r)}` : `${two(m)}:${two(r)}`;
}
// A mark is a number from 0 to the question's marks, in steps of half a mark.
export function examMarkValid(v, max) {
  const n = typeof v === 'string' ? (v.trim() === '' ? NaN : Number(v)) : v;
  return Number.isFinite(n) && n >= 0 && n <= max && Math.abs(n * 2 - Math.round(n * 2)) < 1e-9;
}
export function examPick(list, n, rng = Math.random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, Math.max(0, n));
}
const exR2 = (x) => Math.round(x * 100) / 100;

// Totals and analysis of one attempt. Unmarked items count as 0 here; the screens only show a result after every item is marked.
export function examResult(a) {
  const items = a.items || [];
  const total = items.reduce((s, i) => s + i.marks, 0);
  const score = items.reduce((s, i) => s + (Number.isFinite(i.awarded) ? i.awarded : 0), 0);
  const group = (keyOf) => { const m = new Map(); for (const i of items) { const k = keyOf(i); const g = m.get(k) || { key: k, got: 0, total: 0 }; g.got += Number.isFinite(i.awarded) ? i.awarded : 0; g.total += i.marks; m.set(k, g); } return [...m.values()].map((g) => ({ ...g, pct: g.total ? exR2(g.got / g.total * 100) : 0 })); };
  const count = (how) => items.filter((i) => i.markedBy === how).length;
  return {
    score: exR2(score), total: exR2(total), pct: total ? exR2(score / total * 100) : 0,
    byChapter: group((i) => i.chapterId || ''), byType: group((i) => i.qtype || ''),
    lost: items.filter((i) => Number.isFinite(i.awarded) && i.awarded < i.marks).map((i) => ({ key: i.key, text: i.text, chapterId: i.chapterId, got: i.awarded, marks: i.marks, lost: exR2(i.marks - i.awarded) })).sort((x, y) => y.lost - x.lost),
    official: count('official'), self: count('self'), unanswered: count('unanswered'), count: items.length,
    timeUsedSec: a.submittedAt ? Math.max(0, Math.round((a.submittedAt - a.startedAt) / 1000)) : null,
  };
}
// Two finished attempts side by side. Chapters are compared only where both attempts have them.
export function examCompare(a, b) {
  const A = examResult(a), B = examResult(b), bm = new Map(B.byChapter.map((c) => [c.key, c]));
  const chapters = A.byChapter.filter((c) => bm.has(c.key)).map((c) => { const o = bm.get(c.key), diff = exR2(o.pct - c.pct); return { chapterId: c.key, pctA: c.pct, pctB: o.pct, diff, verdict: Math.abs(diff) < 1 ? 'same' : diff > 0 ? 'better' : 'worse' }; });
  return { A, B, chapters, sameTest: !!(a.paperId && a.paperId === b.paperId), diffPct: exR2(B.pct - A.pct) };
}
