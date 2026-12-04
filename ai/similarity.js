// Duplicate detection for flashcards: exact and similar. Pure functions; nothing is merged automatically.
const STOP = new Set('a an the of and or to in on for with is are was were be by as at it its that this which from into than then do does what who how why when where'.split(' '));

export function normalise(s) {
  return String(s ?? '').toLowerCase().replace(/__/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}
const stem = (w) => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
export function tokens(s) {
  return new Set(normalise(s).split(' ').filter((w) => w.length > 1 && !STOP.has(w)).map(stem));
}
export function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

export function prepare(card) {
  return { card, nq: normalise(card.question), na: normalise(card.answer), tq: tokens(card.question), ta: tokens(card.answer) };
}

// Returns { kind: 'exact' | 'similar', score } or null.
export function compare(a, b) {
  if (a.nq && a.nq === b.nq) return a.na === b.na ? { kind: 'exact', score: 1 } : { kind: 'similar', score: 0.95 };
  const jq = jaccard(a.tq, b.tq);
  const ja = jaccard(a.ta, b.ta);
  if (jq >= 0.65 || (jq >= 0.5 && ja >= 0.6)) return { kind: 'similar', score: Math.max(jq, (jq + ja) / 2) };
  return null;
}

// For each candidate: its best match among existing cards or among EARLIER candidates in the same batch.
export function findDuplicates(candidates, existing) {
  const ex = existing.map(prepare);
  const prepared = candidates.map(prepare);
  return prepared.map((p, i) => {
    let best = null;
    const consider = (other, where, index) => {
      const hit = compare(p, other);
      if (hit && (!best || hit.score > best.score || (hit.kind === 'exact' && best.kind !== 'exact'))) {
        best = { ...hit, where, matchId: other.card.id ?? null, matchQuestion: other.card.question, matchIndex: index };
      }
    };
    ex.forEach((o, k) => consider(o, 'existing', k));
    for (let j = 0; j < i; j++) consider(prepared[j], 'batch', j);
    return best;
  });
}
