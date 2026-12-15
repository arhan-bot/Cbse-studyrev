import { dbGet, dbPut, dbGetAll, dbGetAllKeys, dbGetByIndex, dbPutMany, newId } from './db.js';
import { announceDelete } from './recycle.js';
import { CURRICULUM, CURRICULUM_SESSION, CURRICULUM_VERSION } from './curriculum.js';

// Official records get deterministic IDs so they are identical on every device and survive backup/restore.
const subjectId = (code, cls) => `sub:${code}:${cls}`;
const chapterId = (code, cls, n) => `ch:${code}:${cls}:${n}`;
const topicId = (code, cls, n, i) => `tp:${code}:${cls}:${n}:${i}`;

function base(extra) {
  const now = Date.now();
  return { createdAt: now, updatedAt: now, deletedAt: null, ...extra };
}

// Adds any official record that is missing. Never overwrites or removes anything the student has.
export async function seedCurriculum() {
  const done = await dbGet('meta', 'curriculum-seed');
  if (done && done.value.version === CURRICULUM_VERSION && done.value.session === CURRICULUM_SESSION) return;

  const subjects = [], chapters = [], topics = [];
  CURRICULUM.forEach((s, si) => {
    const sid = subjectId(s.code, s.classLevel);
    subjects.push(base({
      id: sid, classLevel: s.classLevel, name: s.name, code: s.code,
      source: 'official', session: CURRICULUM_SESSION, sourceNote: s.source, order: si,
    }));
    let n = 0;
    for (const p of s.parts) {
      for (const unit of p.units) {
        n += 1;
        const cid = chapterId(s.code, s.classLevel, n);
        chapters.push(base({
          id: cid, subjectId: sid, label: unit.label, title: unit.title, part: p.name,
          source: 'official', session: CURRICULUM_SESSION, order: n,
        }));
        unit.topics.forEach((t, i) => {
          topics.push(base({
            id: topicId(s.code, s.classLevel, n, i + 1), chapterId: cid, subjectId: sid, title: t,
            source: 'official', session: CURRICULUM_SESSION, order: i + 1,
          }));
        });
      }
    }
  });

  for (const [store, records] of [['subjects', subjects], ['chapters', chapters], ['topics', topics]]) {
    const existing = new Set(await dbGetAllKeys(store));
    await dbPutMany(store, records.filter((r) => !existing.has(r.id)));
  }
  await dbPut('meta', { key: 'curriculum-seed', value: { session: CURRICULUM_SESSION, version: CURRICULUM_VERSION, at: Date.now() } });
}

const alive = (r) => !r.deletedAt;
const byOrder = (a, b) => a.order - b.order;

export async function listSubjects(classLevel) {
  const rows = await dbGetByIndex('subjects', 'byClass', classLevel);
  return rows.filter(alive).sort(byOrder);
}

export async function getSubject(id) { const r = await dbGet('subjects', id); return r && alive(r) ? r : null; }
export async function getChapter(id) { const r = await dbGet('chapters', id); return r && alive(r) ? r : null; }

export async function listChapters(subjectIdValue) {
  const rows = await dbGetByIndex('chapters', 'bySubject', subjectIdValue);
  return rows.filter(alive).sort(byOrder);
}

export async function listTopics(chapterIdValue) {
  const rows = await dbGetByIndex('topics', 'byChapter', chapterIdValue);
  return rows.filter(alive).sort(byOrder);
}

// Chapter and topic counts per subject, for the My Subjects cards.
export async function countsBySubject() {
  const [chapters, topics] = await Promise.all([dbGetAll('chapters'), dbGetAll('topics')]);
  const out = {};
  for (const c of chapters.filter(alive)) (out[c.subjectId] ||= { chapters: 0, topics: 0 }).chapters++;
  for (const t of topics.filter(alive)) (out[t.subjectId] ||= { chapters: 0, topics: 0 }).topics++;
  return out;
}

export async function topicCountsByChapter(subjectIdValue) {
  const topics = (await dbGetAll('topics')).filter((t) => alive(t) && t.subjectId === subjectIdValue);
  const out = {};
  for (const t of topics) out[t.chapterId] = (out[t.chapterId] || 0) + 1;
  return out;
}

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();

// ---- Custom items (official items are read-only) ----
export async function addCustomSubject(classLevel, name) {
  name = clean(name);
  if (!name) throw new Error('Enter a subject name.');
  const rows = await listSubjects(classLevel);
  if (rows.some((r) => r.name.toLowerCase() === name.toLowerCase())) throw new Error('This class already has a subject with that name.');
  return dbPut('subjects', base({ id: newId(), classLevel, name, code: null, source: 'custom', session: null, order: Date.now() }));
}

export async function addCustomChapter(subject, title) {
  title = clean(title);
  if (!title) throw new Error('Enter a chapter name.');
  return dbPut('chapters', base({
    id: newId(), subjectId: subject.id, label: null, title, part: null,
    source: 'custom', session: null, order: Date.now(),
  }));
}

export async function addCustomTopic(chapter, title) {
  title = clean(title);
  if (!title) throw new Error('Enter a topic name.');
  return dbPut('topics', base({
    id: newId(), chapterId: chapter.id, subjectId: chapter.subjectId, title,
    source: 'custom', session: null, order: Date.now(),
  }));
}

export async function renameCustom(store, id, value) {
  const rec = await dbGet(store, id);
  if (!rec) throw new Error('Item not found.');
  if (rec.source !== 'custom') throw new Error('Official curriculum items cannot be edited.');
  value = clean(value);
  if (!value) throw new Error('The name cannot be empty.');
  rec[store === 'subjects' ? 'name' : 'title'] = value;
  rec.updatedAt = Date.now();
  return dbPut(store, rec);
}

// Soft delete: records are flagged, not erased, so they can be recovered when the Recycle Bin is built.
export async function softDeleteCustom(store, id) {
  const rec = await dbGet(store, id);
  if (!rec) return;
  if (rec.source !== 'custom') throw new Error('Official curriculum items cannot be deleted.');
  const now = Date.now();
  const batch = { subjects: [], chapters: [], topics: [] };
  rec.deletedAt = now; rec.updatedAt = now;
  batch[store].push(rec);
  if (store === 'subjects') {
    for (const c of await dbGetByIndex('chapters', 'bySubject', id)) if (!c.deletedAt) { c.deletedAt = now; c.updatedAt = now; batch.chapters.push(c); }
    for (const t of (await dbGetAll('topics')).filter((t) => t.subjectId === id && !t.deletedAt)) { t.deletedAt = now; t.updatedAt = now; batch.topics.push(t); }
  } else if (store === 'chapters') {
    for (const t of await dbGetByIndex('topics', 'byChapter', id)) if (!t.deletedAt) { t.deletedAt = now; t.updatedAt = now; batch.topics.push(t); }
  }
  for (const k of Object.keys(batch)) await dbPutMany(k, batch[k]);
  announceDelete(store, id);
}
