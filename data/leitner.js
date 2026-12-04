// Three-box Leitner engine. Pure functions: no storage, no screens, so every rule can be tested directly.
// There are no calendar intervals. Sessions are built by picking cards from each box (spec 7.2).

// Spec 7.1, implemented exactly:
//   correct:   1 -> 2, 2 -> 3, 3 stays 3
//   incorrect: 1 stays 1, 2 -> 1, 3 -> 2
export function nextBox(box, correct) {
  if (![1, 2, 3].includes(box)) throw new RangeError('Invalid box: ' + box + ' (must be 1, 2 or 3).');
  if (correct) return Math.min(box + 1, 3);
  return Math.max(box - 1, 1);
}

// Default split for a session of n questions. For n = 10 this is exactly 5 / 3 / 2 (spec 7.2).
// For other lengths: about 50% Box 1 (rounded up), 30% Box 2 (rounded), remainder Box 3.
function assertSessionLength(n) {
  if (!Number.isInteger(n) || n < 1) throw new RangeError('Session length must be a whole number of at least 1 (got ' + n + ').');
}

export function baseAllocation(n) {
  assertSessionLength(n);
  const b1 = Math.ceil(n * 0.5);
  const b2 = Math.round(n * 0.3);
  return { 1: b1, 2: b2, 3: n - b1 - b2 };
}

// How many cards to take from each box, given how many cards each box actually has.
// Boxes with too few cards give everything they have; the shortfall is redistributed
// Box 1 first, then Box 2, then Box 3. Cards are never repeated to fill a session.
export function allocate(n, available) {
  const base = baseAllocation(n);
  for (const b of [1, 2, 3]) {
    const a = available[b] ?? 0;
    if (!Number.isInteger(a) || a < 0) throw new RangeError('Card count for box ' + b + ' must be a whole number of 0 or more (got ' + a + ').');
  }
  const take = {};
  let taken = 0;
  for (const b of [1, 2, 3]) {
    take[b] = Math.min(base[b], available[b] || 0);
    taken += take[b];
  }
  let leftover = n - taken;
  for (const b of [1, 2, 3]) {
    if (leftover <= 0) break;
    const extra = Math.min(leftover, (available[b] || 0) - take[b]);
    take[b] += extra;
    leftover -= extra;
  }
  return take;
}

export function shuffle(array, rng = Math.random) {
  const a = array.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const r = rng();
    if (typeof r !== 'number' || !Number.isFinite(r) || r < 0 || r >= 1) {
      throw new RangeError('The random number generator must return a number from 0 up to (but not including) 1 (got ' + r + ').');
    }
    const j = Math.floor(r * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const hasValidBox = (card) => card.box === 1 || card.box === 2 || card.box === 3;

// Cards whose box is not 1, 2 or 3. The revision screen uses this to warn the student, and the
// data-integrity check (Phase 11) will report the same cards. Nothing is deleted or repaired silently.
export function invalidBoxCards(cards) {
  return cards.filter((c) => !hasValidBox(c));
}

// Picks the cards for a session. `cards` must already be limited to active (not retired, not deleted) cards.
export function selectSession(cards, n, rng = Math.random) {
  assertSessionLength(n);
  const bad = invalidBoxCards(cards);
  if (bad.length) {
    throw new RangeError(bad.length + ' card(s) have an invalid box value (first: ' + bad[0].id + ', box ' + bad[0].box + '). Use invalidBoxCards() to find and report them.');
  }
  const byBox = { 1: [], 2: [], 3: [] };
  for (const c of cards) byBox[c.box].push(c);
  const take = allocate(n, { 1: byBox[1].length, 2: byBox[2].length, 3: byBox[3].length });
  const picked = [];
  for (const b of [1, 2, 3]) picked.push(...shuffle(byBox[b], rng).slice(0, take[b]));
  return shuffle(picked, rng); // final order is randomised
}
