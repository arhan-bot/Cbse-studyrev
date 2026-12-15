// Recycle Bin (Phase 11). Deleting in this app only flags a record (deletedAt). The bin lists those records,
// restores them, or removes them for good. Records left in the bin for more than 30 days are removed automatically.
// A flashcard's revision attempts are history and are NEVER removed, even when the card is.
import { dbGet, dbGetAll, dbPut, dbPutMany, dbDelete } from './db.js';

export const BIN_RETENTION_DAYS = 30;
const DAY = 86400000;
export const BIN_STORES = {
  flashcards: { kind: 'Flashcard', title: (r) => r.question },
  notes: { kind: 'Note', title: (r) => r.title },
  formulas: { kind: 'Formula', title: (r) => r.name },
  questions: { kind: 'Question', title: (r) => r.text },
  examPapers: { kind: 'Exam paper', title: (r) => r.title },
  planTasks: { kind: 'Planner task', title: (r) => r.activity },
  timetable: { kind: 'Timetable lesson', title: (r) => r.title },
  planGoals: { kind: 'Exam date', title: (r) => r.name },
  imports: { kind: 'Import', title: (r) => r.name },
  subjects: { kind: 'Custom subject', title: (r) => r.name },
  chapters: { kind: 'Custom chapter', title: (r) => r.title },
  topics: { kind: 'Custom topic', title: (r) => r.title },
};
export const binTitle = (store, rec) => String((BIN_STORES[store]?.title(rec)) || 'Untitled').slice(0, 80);

// Tells the screen that something was just deleted, so it can offer "Undo". Does nothing outside a browser page.
export function announceDelete(store, id) {
  if (typeof window !== 'undefined' && window.dispatchEvent && typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent('cbse:deleted', { detail: { store, id } }));
}

export const daysLeft = (rec, now = Date.now()) => Math.max(0, Math.ceil(BIN_RETENTION_DAYS - (now - rec.deletedAt) / DAY));
export const isExpired = (rec, now = Date.now()) => !!rec.deletedAt && now - rec.deletedAt > BIN_RETENTION_DAYS * DAY;

// Deleted items the student can see. Items a new plan replaced (deletedBy 'plan') and the children of a deleted
// custom subject or chapter (deleted in the same moment) are not listed separately.
export async function listBin(now = Date.now()) {
  const all = {};
  for (const s of Object.keys(BIN_STORES)) all[s] = await dbGetAll(s);
  const sameTime = (parent, child) => parent && parent.deletedAt && parent.deletedAt === child.deletedAt;
  const subj = new Map(all.subjects.map((r) => [r.id, r])), chap = new Map(all.chapters.map((r) => [r.id, r]));
  const out = [];
  for (const [store, def] of Object.entries(BIN_STORES)) {
    for (const r of all[store]) {
      if (!r.deletedAt || r.deletedBy === 'plan') continue;
      if (store === 'chapters' && sameTime(subj.get(r.subjectId), r)) continue;
      if (store === 'topics' && (sameTime(chap.get(r.chapterId), r) || sameTime(subj.get(r.subjectId), r))) continue;
      out.push({ store, kind: def.kind, id: r.id, title: binTitle(store, r), deletedAt: r.deletedAt, daysLeft: daysLeft(r, now) });
    }
  }
  return out.sort((a, b) => b.deletedAt - a.deletedAt);
}

export async function restoreFromBin(store, id) {
  if (!BIN_STORES[store]) throw new Error('Unknown kind of item.');
  const rec = await dbGet(store, id);
  if (!rec || !rec.deletedAt) return false;
  const at = rec.deletedAt, now = Date.now(), batch = [];
  const back = (r) => { const { deletedBy, ...rest } = r; return { ...rest, deletedAt: null, updatedAt: now }; };
  batch.push([store, back(rec)]);
  // A custom subject or chapter was deleted together with what is inside it: bring that back too.
  if (store === 'subjects') {
    for (const c of await dbGetAll('chapters')) if (c.subjectId === id && c.deletedAt === at) batch.push(['chapters', back(c)]);
    for (const t of await dbGetAll('topics')) if (t.subjectId === id && t.deletedAt === at) batch.push(['topics', back(t)]);
  } else if (store === 'chapters') {
    for (const t of await dbGetAll('topics')) if (t.chapterId === id && t.deletedAt === at) batch.push(['topics', back(t)]);
  }
  for (const s of new Set(batch.map((b) => b[0]))) await dbPutMany(s, batch.filter((b) => b[0] === s).map((b) => b[1]));
  return true;
}

export async function purgeForever(store, id) {
  if (!BIN_STORES[store]) throw new Error('Unknown kind of item.');
  const rec = await dbGet(store, id);
  if (!rec || !rec.deletedAt) return false;   // only things that are in the bin can be removed for good
  if (store === 'imports') {
    await dbDelete('importFiles', id);
    if (rec.extractId) { await dbDelete('drafts', rec.extractId); await dbDelete('extracts', rec.extractId); }
  }
  await dbDelete(store, id);
  return true;
}

export async function emptyBin() {
  let n = 0;
  for (const it of await listBin()) if (await purgeForever(it.store, it.id)) n++;
  return n;
}

// Removes what has been in the bin for more than 30 days (including items a new plan replaced).
export async function purgeExpired(now = Date.now()) {
  let n = 0;
  for (const store of Object.keys(BIN_STORES)) {
    for (const r of await dbGetAll(store)) if (isExpired(r, now) && await purgeForever(store, r.id)) n++;
  }
  return n;
}
