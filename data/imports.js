import { dbGet, dbGetAll, dbPut, dbPutAcross, dbDelete, newId } from './db.js';
import { announceDelete } from './recycle.js';
import { listSubjects, listChapters, listTopics } from './curriculum-store.js';
import { buildIndex, suggest } from '../ai/organise.js';

// ---------------------------------------------------------------- saving and reading imports
// extraction: { type, sections, table, warnings }   (from import/extract.js)
export async function saveImport(file, extraction) {
  const importId = newId(), extractId = newId(), now = Date.now();
  const bytes = await file.arrayBuffer();
  const imp = {
    id: importId, name: file.name, size: file.size, kind: extraction.type, addedAt: now, updatedAt: now,
    originalKept: true, extractId, deletedAt: null,
  };
  const extract = {
    id: extractId, importId, createdAt: now, updatedAt: now, warnings: extraction.warnings || [],
    table: extraction.table || null,
    sections: extraction.sections.map((s, i) => ({
      id: `s${i + 1}`, title: s.title, text: s.text, include: true,
      subjectId: '', chapterId: '', topicId: '', confirmed: false, suggestion: null,
    })),
  };
  // Original bytes and extracted content go to different stores.
  await dbPutAcross([['imports', imp], ['importFiles', { id: importId, name: file.name, bytes }], ['extracts', extract]]);
  return { imp, extract };
}

export async function listImports() {
  return (await dbGetAll('imports')).filter((i) => !i.deletedAt).sort((a, b) => b.addedAt - a.addedAt);
}
export async function getImport(id) { const i = await dbGet('imports', id); return i && !i.deletedAt ? i : null; }
export async function getExtract(id) { return dbGet('extracts', id); }

export async function saveExtract(extract) {
  extract.updatedAt = Date.now();
  await dbPut('extracts', extract);
  return extract;
}

// Deletes ONLY the original file. The import record and the extracted text stay.
export async function deleteOriginal(importId) {
  const imp = await dbGet('imports', importId);
  if (!imp) return;
  await dbDelete('importFiles', importId);
  imp.originalKept = false; imp.updatedAt = Date.now();
  await dbPut('imports', imp);
}

// Soft delete (recoverable once the Recycle Bin exists). The extract is kept.
export async function deleteImport(importId) {
  const imp = await dbGet('imports', importId);
  if (!imp) return;
  imp.deletedAt = Date.now(); imp.updatedAt = imp.deletedAt;
  await dbPut('imports', imp);
  announceDelete('imports', importId);
}

// ---------------------------------------------------------------- drafts (generated cards awaiting approval)
export async function getDrafts(extractId) { const d = await dbGet('drafts', extractId); return d ? d.cards : []; }
export async function saveDrafts(extractId, cards) { await dbPut('drafts', { id: extractId, cards, updatedAt: Date.now() }); }
export async function clearDrafts(extractId) { await saveDrafts(extractId, []); }

// ---------------------------------------------------------------- organisation suggestions
// Loads the whole curriculum once so each section can be matched against every chapter.
export async function loadCurriculumTree() {
  const subjects = [...(await listSubjects('11')), ...(await listSubjects('12'))];
  const chapters = [];
  for (const s of subjects) {
    for (const c of await listChapters(s.id)) {
      const topics = await listTopics(c.id);
      chapters.push({ id: c.id, subjectId: s.id, classLevel: s.classLevel, subjectName: s.name, label: c.label, title: c.title, topics: topics.map((t) => t.title), topicItems: topics.map((t) => ({ id: t.id, title: t.title })) });
    }
  }
  return { subjects, chapters };
}

export function suggestForSections(extract, tree) {
  const index = buildIndex(tree.chapters);
  for (const s of extract.sections) {
    if (s.suggestion) continue;
    const r = suggest(index, s.title, s.text);
    s.suggestion = {
      status: r.status,
      matches: r.matches.map((m) => ({ chapterId: m.chapter.id, subjectId: m.chapter.subjectId, score: Math.round(m.score * 100) / 100 })),
    };
    if (!s.chapterId && r.matches[0] && r.status !== 'outside') { // pre-fill only; the student still confirms
      s.subjectId = r.matches[0].chapter.subjectId;
      s.chapterId = r.matches[0].chapter.id;
    }
  }
  return extract;
}
