import { dbGet, dbGetAll, dbGetByIndex, dbPut, dbPutAcross, newId } from './db.js';
import { announceDelete } from './recycle.js';
import { nextBox, selectSession, invalidBoxCards } from './leitner.js';

export const FORMATS = {
  qa: 'Question and answer',
  definition: 'Definition',
  numerical: 'Numerical',
  image: 'Image-based',
  long: 'Long answer',
};

export const SOURCES = [
  'Student-created', 'NCERT', 'CBSE sample paper', 'CBSE previous-year paper',
  'CBSE marking scheme', 'Student-uploaded question bank',
  'Generated from uploaded material', 'Imported from file', 'Other',
];

const isAlive = (c) => !c.deletedAt;
const trimText = (s) => String(s ?? '').trim();

function validate(f) {
  if (!f.subjectId) throw new Error('Choose a subject.');
  if (!f.chapterId) throw new Error('Choose a chapter.');
  if (!FORMATS[f.format]) throw new Error('Choose a card format.');
  if (!trimText(f.question)) throw new Error('Enter the question.');
  if (!trimText(f.answer)) throw new Error('Enter the answer.');
  if (f.format === 'image' && !f.image) throw new Error('An image-based card needs an image.');
  if (!SOURCES.includes(f.source)) throw new Error('Choose the source of this question.');
  if (f.source === 'Other' && !trimText(f.sourceNote)) throw new Error('Describe the source.');
}

// Only these fields can be changed by editing. Box, status, stats and history are never touched by an edit.
const EDITABLE = ['subjectId', 'chapterId', 'topicId', 'format', 'question', 'answer', 'explanation', 'hint', 'source', 'sourceNote', 'image'];

export async function createCard(fields) {
  validate(fields);
  const now = Date.now();
  const card = {
    id: newId(), topicId: null, explanation: '', hint: '', sourceNote: '', image: null,
    ...Object.fromEntries(EDITABLE.filter((k) => k in fields).map((k) => [k, typeof fields[k] === 'string' ? trimText(fields[k]) : fields[k]])),
    box: 1, status: 'active', retiredAt: null,
    stats: { attempts: 0, correct: 0, incorrect: 0, lastAttemptAt: null, lastResult: null },
    createdAt: now, updatedAt: now, deletedAt: null,
  };
  await dbPut('flashcards', card);
  return card;
}

export async function updateCard(id, fields) {
  const card = await dbGet('flashcards', id);
  if (!card || card.deletedAt) throw new Error('Card not found.');
  const merged = { ...card };
  for (const k of EDITABLE) if (k in fields) merged[k] = typeof fields[k] === 'string' ? trimText(fields[k]) : fields[k];
  validate(merged);
  merged.updatedAt = Date.now();
  await dbPut('flashcards', merged); // box, status, stats and attempts are carried over unchanged
  return merged;
}

export async function getCard(id) {
  const c = await dbGet('flashcards', id);
  return c && isAlive(c) ? c : null;
}

// filter: { subjectId, chapterId, box, status }  (status defaults to 'active')
export async function listCards(filter = {}) {
  const status = filter.status || 'active';
  return (await dbGetAll('flashcards')).filter((c) =>
    isAlive(c) && c.status === status &&
    (!filter.subjectId || c.subjectId === filter.subjectId) &&
    (!filter.chapterId || c.chapterId === filter.chapterId) &&
    (!filter.box || c.box === Number(filter.box)));
}

export async function boxCounts(filter = {}) {
  const out = { 1: 0, 2: 0, 3: 0, invalid: 0, total: 0 };
  const cards = await listCards(filter);
  for (const c of cards) { if (out[c.box] !== undefined && [1, 2, 3].includes(c.box)) out[c.box]++; else out.invalid++; out.total++; }
  return out;
}

// Merging keeps the EXISTING card (its box, statistics and attempt history are untouched) and only fills
// fields that are empty from the incoming card. Nothing is ever merged without the student choosing it.
export async function mergeIntoExisting(existingId, incoming) {
  const card = await dbGet('flashcards', existingId);
  if (!card || card.deletedAt) throw new Error('The card to merge into was not found.');
  for (const k of ['explanation', 'hint']) if (!trimText(card[k]) && trimText(incoming[k])) card[k] = trimText(incoming[k]);
  if (!card.image && incoming.image) card.image = incoming.image;
  card.updatedAt = Date.now();
  await dbPut('flashcards', card);
  return card;
}

// Retiring keeps the card, its box and all history. Retired cards are left out of revision until restored.
export async function retireCard(id) { return setStatus(id, 'retired'); }
export async function restoreCard(id) { return setStatus(id, 'active'); }
async function setStatus(id, status) {
  const card = await dbGet('flashcards', id);
  if (!card || card.deletedAt) throw new Error('Card not found.');
  card.status = status;
  card.retiredAt = status === 'retired' ? Date.now() : null;
  card.updatedAt = Date.now();
  await dbPut('flashcards', card);
  return card;
}

// Soft delete: the card is flagged, not erased, and its attempts stay in the history store.
export async function deleteCard(id) {
  const card = await dbGet('flashcards', id);
  if (!card) return;
  card.deletedAt = Date.now(); card.updatedAt = card.deletedAt;
  await dbPut('flashcards', card);
  announceDelete('flashcards', id);
}

// Builds a revision session. Cards with a damaged box value are left out, and returned so the screen can warn.
export async function buildSession(n, filter = {}, rng = Math.random) {
  const cards = await listCards(filter);
  const skipped = invalidBoxCards(cards);
  const usable = cards.filter((c) => !skipped.includes(c));
  return { cards: selectSession(usable, n, rng), skipped, available: usable.length };
}

// Records an answer: moves the card (spec 7.1) and stores the attempt, in one atomic write.
export async function recordAttempt(cardId, correct, { mode = 'self', typedAnswer = '', sessionId = null } = {}) {
  const card = await dbGet('flashcards', cardId);
  if (!card || card.deletedAt) throw new Error('Card not found.');
  const now = Date.now();
  const boxBefore = card.box;
  const boxAfter = nextBox(boxBefore, correct);
  const attempt = {
    id: newId(), cardId, subjectId: card.subjectId, chapterId: card.chapterId, sessionId,
    at: now, correct: !!correct, mode, typedAnswer: trimText(typedAnswer), boxBefore, boxAfter,
  };
  card.box = boxAfter;
  card.stats = {
    attempts: card.stats.attempts + 1,
    correct: card.stats.correct + (correct ? 1 : 0),
    incorrect: card.stats.incorrect + (correct ? 0 : 1),
    lastAttemptAt: now, lastResult: correct ? 'correct' : 'incorrect',
  };
  card.updatedAt = now;
  await dbPutAcross([['flashcards', card], ['attempts', attempt]]);
  return { card, attempt, boxBefore, boxAfter };
}

export async function attemptsForCard(cardId) {
  return (await dbGetByIndex('attempts', 'byCard', cardId)).sort((a, b) => b.at - a.at);
}

// Mistakes Collection: every card that has ever been answered incorrectly. It is built from the permanent
// attempt history, so a card stays here even after the student improves.
export async function mistakesCollection() {
  const [attempts, cards] = await Promise.all([dbGetAll('attempts'), dbGetAll('flashcards')]);
  const byCard = new Map(cards.filter(isAlive).map((c) => [c.id, c]));
  const grouped = new Map();
  for (const a of attempts) {
    const card = byCard.get(a.cardId);
    if (!card) continue;
    const g = grouped.get(a.cardId) || { card, attempts: [], mistakes: 0, lastMistakeAt: 0 };
    g.attempts.push(a);
    if (!a.correct) { g.mistakes++; g.lastMistakeAt = Math.max(g.lastMistakeAt, a.at); }
    grouped.set(a.cardId, g);
  }
  return [...grouped.values()]
    .filter((g) => g.mistakes > 0)
    .map((g) => ({ ...g, attempts: g.attempts.sort((x, y) => y.at - x.at) }))
    .sort((x, y) => y.lastMistakeAt - x.lastMistakeAt);
}

// Downscales an uploaded image so it stays small in local storage. The result is stored inside the card.
export async function prepareImage(file, maxSide = 1200, quality = 0.85) {
  if (!file || !file.type.startsWith('image/')) throw new Error('Choose an image file.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('This image could not be read.'));
      el.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); // flatten transparency for JPEG
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}
