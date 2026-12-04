// The student's thumbs up/down on AI-made notes. Stored only on this device. Used to guide later requests for the same style.
import { dbGetAll, dbPut } from './db.js';

export const FEEDBACK_EXCERPT = 600;
const feedbackText = (v, n) => String(v ?? '').trim().slice(0, n);

// One rating per generated result: rating again replaces the earlier one (same generationId).
export async function saveFeedback({ generationId, style, rating, comment = '', excerpt = '', subjectId = '', chapterId = '' }) {
  if (!generationId) throw new Error('Missing result id.');
  if (!['up', 'down'].includes(rating)) throw new Error('Rating must be up or down.');
  const row = { id: 'fb:' + generationId, style, rating, comment: feedbackText(comment, 200), excerpt: feedbackText(excerpt, FEEDBACK_EXCERPT), subjectId, chapterId, createdAt: Date.now() };
  await dbPut('noteFeedback', row);
  return row;
}

export async function listFeedback(style) {
  return (await dbGetAll('noteFeedback')).filter((f) => !style || f.style === style).sort((a, b) => b.createdAt - a.createdAt);
}

// What the next request for this style learns from: up to 2 liked examples (with comments) and up to 3 dislike comments.
export async function learnedFor(style) {
  const all = await listFeedback(style);
  const up = all.filter((f) => f.rating === 'up'), down = all.filter((f) => f.rating === 'down');
  return {
    up: up.length, down: down.length,
    liked: up.filter((f) => f.excerpt).slice(0, 2).map((f) => ({ excerpt: f.excerpt, comment: f.comment })),
    disliked: down.filter((f) => f.comment).slice(0, 3).map((f) => f.comment),
  };
}
