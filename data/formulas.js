// Formula Library: formulas the student approved, stored locally. Deletes are soft.
import { dbGet, dbGetAll, dbPut, dbPutAcross, newId } from './db.js';
import { announceDelete } from './recycle.js';
import { normaliseFormula } from './formula-find.js';

export const MAX_FORMULA = 500;
const formulaAlive = (f) => f && !f.deletedAt;
const FORMULA_EDITABLE = ['subjectId', 'chapterId', 'topicId', 'name', 'formula', 'note', 'sourceNote'];
const text = (v, max) => String(v ?? '').trim().slice(0, max);

function validateFormula(f) {
  if (!f.subjectId) throw new Error('Choose a subject.');
  if (!f.chapterId) throw new Error('Choose a chapter.');
  if (!f.name) throw new Error('Give the formula a name.');
  if (!f.formula) throw new Error('Enter the formula.');
  if (f.formula.includes('$')) throw new Error('Write the formula without dollar signs.');
  if (f.formula.length > MAX_FORMULA) throw new Error(`A formula can be at most ${MAX_FORMULA} characters.`);
}
function build(fields, now = Date.now()) {
  const f = {
    id: newId(), subjectId: fields.subjectId || '', chapterId: fields.chapterId || '', topicId: fields.topicId || '',
    name: text(fields.name, 120), formula: text(fields.formula, MAX_FORMULA + 1), note: text(fields.note, 500), sourceNote: text(fields.sourceNote, 300),
    createdAt: now, updatedAt: now, deletedAt: null,
  };
  validateFormula(f);
  return f;
}

export async function createFormula(fields) { const f = build(fields); await dbPut('formulas', f); return f; }

// Saves many approved formulas at once. Nothing is saved if one of them is invalid.
export async function createFormulas(list) {
  const rows = list.map((x) => build(x));
  await dbPutAcross(rows.map((r) => ['formulas', r]));
  return rows;
}
export async function getFormula(id) { const f = await dbGet('formulas', id); return formulaAlive(f) ? f : null; }
export async function listFormulas(filter = {}) {
  const q = String(filter.search || '').trim().toLowerCase();
  return (await dbGetAll('formulas')).filter(formulaAlive)
    .filter((f) => (!filter.subjectId || f.subjectId === filter.subjectId) && (!filter.chapterId || f.chapterId === filter.chapterId)
      && (!q || (f.name + ' ' + f.formula + ' ' + f.note).toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name));
}
export async function updateFormula(id, fields) {
  const stored = await dbGet('formulas', id);
  if (!formulaAlive(stored)) throw new Error('This formula was not found.');
  const merged = { ...stored };
  for (const k of FORMULA_EDITABLE) if (k in fields) merged[k] = text(fields[k], k === 'formula' ? MAX_FORMULA + 1 : k === 'name' ? 120 : k === 'sourceNote' ? 300 : k === 'note' ? 500 : 100);
  validateFormula(merged);
  merged.updatedAt = Date.now();
  await dbPut('formulas', merged);
  return merged;
}
export async function softDeleteFormula(id) {
  const f = await dbGet('formulas', id);
  if (!f || f.deletedAt) return;
  await dbPut('formulas', { ...f, deletedAt: Date.now() });
  announceDelete('formulas', id);
}
// Which of these formulas are already in the chapter's library (ignoring spaces)?
export async function existingFormulaKeys(chapterId) {
  return new Set((await listFormulas({ chapterId })).map((f) => normaliseFormula(f.formula)));
}
