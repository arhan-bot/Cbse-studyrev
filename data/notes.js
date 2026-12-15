// Notes: typed text, handwriting, images and diagrams in one note. Stored locally. Deletes are soft.
import { dbGet, dbGetAll, dbPut, newId } from './db.js';
import { announceDelete } from './recycle.js';

export const MAX_TITLE = 200;
export const MAX_BLOCKS = 300;
export const BLOCK_TYPES = ['text', 'ink', 'image', 'diagram'];
const noteAlive = (n) => n && !n.deletedAt;
const NOTE_EDITABLE = ['title', 'subjectId', 'chapterId', 'topicId', 'blocks', 'sourceNote'];

export function newBlock(type, extra = {}) {
  const base = { id: newId(), type };
  if (type === 'text') return { ...base, text: '', ...extra };
  if (type === 'ink') return { ...base, width: 1000, height: 600, strokes: [], ...extra };
  if (type === 'image') return { ...base, src: '', caption: '', ...extra };
  if (type === 'diagram') return { ...base, kind: 'flow', width: 1000, height: 600, nodes: [], edges: [], ...extra };
  throw new Error('Unknown note block type.');
}

function validateNote(note) {
  if (typeof note.title !== 'string') throw new Error('A note needs a title.');
  if (note.title.length > MAX_TITLE) throw new Error(`The title can be at most ${MAX_TITLE} characters.`);
  if (!Array.isArray(note.blocks)) throw new Error('A note needs a list of blocks.');
  if (note.blocks.length > MAX_BLOCKS) throw new Error(`A note can hold at most ${MAX_BLOCKS} blocks. Start a second note.`);
  for (const b of note.blocks) if (!b || !BLOCK_TYPES.includes(b.type)) throw new Error('A note block is damaged.');
}

export async function createNote(fields = {}) {
  const now = Date.now();
  const note = {
    id: newId(),
    title: (fields.title || '').trim() || 'Untitled note',
    subjectId: fields.subjectId || '', chapterId: fields.chapterId || '', topicId: fields.topicId || '',
    blocks: fields.blocks || [newBlock('text')],
    aiGenerated: !!fields.aiGenerated, sourceNote: fields.sourceNote || '',
    createdAt: now, updatedAt: now, deletedAt: null,
  };
  validateNote(note);
  await dbPut('notes', note);
  return note;
}

export async function getNote(id) { const n = await dbGet('notes', id); return noteAlive(n) ? n : null; }

// Newest first. filter: { subjectId, chapterId }
export async function listNotes(filter = {}) {
  return (await dbGetAll('notes')).filter(noteAlive)
    .filter((n) => (!filter.subjectId || n.subjectId === filter.subjectId) && (!filter.chapterId || n.chapterId === filter.chapterId))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function updateNote(id, fields) {
  const stored = await dbGet('notes', id);
  if (!noteAlive(stored)) throw new Error('This note was not found.');
  const merged = { ...stored };
  for (const k of NOTE_EDITABLE) if (k in fields) merged[k] = typeof fields[k] === 'string' ? fields[k].slice(0, k === 'title' ? MAX_TITLE : 2000) : fields[k];
  if (!merged.title.trim()) merged.title = 'Untitled note';
  validateNote(merged);
  merged.updatedAt = Date.now();
  await dbPut('notes', merged);
  return merged;
}

export async function softDeleteNote(id) {
  const n = await dbGet('notes', id);
  if (!n || n.deletedAt) return;
  await dbPut('notes', { ...n, deletedAt: Date.now() });
  announceDelete('notes', id);
}
