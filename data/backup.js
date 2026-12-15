// Backup and restore (Phase 11). One file holds everything. Restore REPLACES what is on the device, so a safety copy of the
// current data is kept first (in this browser) and the restore can be undone. The restore itself is all-or-nothing.
import { dbGet, dbGetAll, dbPut, dbDelete, dbReplaceAll, DB_VERSION } from './db.js';

export const BACKUP_FORMAT = 'cbse-revision-backup';
export const BACKUP_VERSION = 1;
export const BACKUP_STORES = [
  'settings', 'subjects', 'chapters', 'topics', 'flashcards', 'attempts', 'imports', 'importFiles', 'extracts', 'drafts', 'notes',
  'formulas', 'noteFeedback', 'questions', 'questionAnswers', 'examPapers', 'examAttempts', 'planConfig', 'timetable', 'planGoals',
  'planTasks', 'pomodoroLog',
];
export const STORE_LABELS = {
  settings: 'Settings', subjects: 'Subjects', chapters: 'Chapters', topics: 'Topics', flashcards: 'Flashcards', attempts: 'Revision history',
  imports: 'Imports', importFiles: 'Original uploaded files', extracts: 'Imported text', drafts: 'Card drafts', notes: 'Notes', formulas: 'Formulas',
  noteFeedback: 'Note ratings', questions: 'Questions', questionAnswers: 'Written answers', examPapers: 'Exam papers', examAttempts: 'Test attempts',
  planConfig: 'Planner settings', timetable: 'Timetable', planGoals: 'Exam dates', planTasks: 'Planner tasks', pomodoroLog: 'Focus sessions',
};
const keyOf = (store) => (store === 'settings' ? 'key' : 'id');

// ---------------------------------------------------------------- binary values (the original uploaded files)
export function toB64(buf) {
  const bytes = buf instanceof ArrayBuffer ? new Uint8Array(buf) : new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromB64(b64) {
  const s = atob(b64), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out.buffer;
}
const isBin = (v) => v instanceof ArrayBuffer || ArrayBuffer.isView(v);
const encodeRecord = (r) => { const o = {}; for (const [k, v] of Object.entries(r)) o[k] = isBin(v) ? { __b64: toB64(v) } : v; return o; };
const decodeRecord = (r) => { const o = {}; for (const [k, v] of Object.entries(r)) o[k] = v && typeof v === 'object' && typeof v.__b64 === 'string' ? fromB64(v.__b64) : v; return o; };

// ---------------------------------------------------------------- making a backup
export async function createBackup({ includeFiles = false, now = Date.now() } = {}) {
  const stores = {}, counts = {};
  for (const s of BACKUP_STORES) {
    if (s === 'importFiles' && !includeFiles) continue;
    const rows = await dbGetAll(s);
    stores[s] = rows.map(encodeRecord);
    counts[s] = rows.length;
  }
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, dbVersion: DB_VERSION, createdAt: now, includesFiles: !!includeFiles, counts, stores };
}
export const backupFileName = (now = Date.now()) => { const d = new Date(now), p = (n) => String(n).padStart(2, '0'); return `cbse-revision-backup-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`; };
export async function setLastBackup(ts = Date.now()) { await dbPut('meta', { key: 'last-backup', value: ts }); }
export async function getLastBackup() { return (await dbGet('meta', 'last-backup'))?.value ?? null; }

// ---------------------------------------------------------------- checking a backup file before anything is touched
export function validateBackup(obj) {
  const bad = (error) => ({ ok: false, error });
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return bad('This file is not a backup made by this app.');
  if (obj.format !== BACKUP_FORMAT) return bad('This file is not a backup made by this app.');
  if (obj.version !== BACKUP_VERSION) return bad('This backup was made in a different format and cannot be read by this version of the app.');
  if (typeof obj.dbVersion === 'number' && obj.dbVersion > DB_VERSION) return bad('This backup was made by a newer version of the app. Update the app first, then try again.');
  if (!obj.stores || typeof obj.stores !== 'object') return bad('This backup file is damaged (it has no data in it).');
  const counts = {}, unknown = [];
  for (const [name, rows] of Object.entries(obj.stores)) {
    if (!BACKUP_STORES.includes(name)) { unknown.push(name); continue; }
    if (!Array.isArray(rows)) return bad(`This backup file is damaged (${STORE_LABELS[name] || name} is unreadable).`);
    const key = keyOf(name), seen = new Set();
    for (const r of rows) {
      if (!r || typeof r !== 'object' || Array.isArray(r) || typeof r[key] !== 'string' || !r[key]) return bad(`This backup file is damaged (a record in ${STORE_LABELS[name]} has no ${key}).`);
      if (seen.has(r[key])) return bad(`This backup file is damaged (${STORE_LABELS[name]} has a repeated record).`);
      seen.add(r[key]);
    }
    counts[name] = rows.length;
  }
  if (!Object.keys(counts).length) return bad('This backup file is empty.');
  return { ok: true, info: { createdAt: obj.createdAt, includesFiles: 'importFiles' in obj.stores, counts, unknown, total: Object.values(counts).reduce((a, b) => a + b, 0) } };
}

// Reads the text of a chosen file and validates it. Never changes any data.
export function parseBackupText(text) {
  let obj;
  try { obj = JSON.parse(text); } catch { return { ok: false, error: 'This file could not be read. It is not a backup made by this app, or it is damaged.' }; }
  const v = validateBackup(obj);
  return v.ok ? { ...v, backup: obj } : v;
}

// ---------------------------------------------------------------- restoring
function toStoreMap(obj) {
  const map = {};
  for (const name of BACKUP_STORES) if (Array.isArray(obj.stores[name])) map[name] = obj.stores[name].map(decodeRecord);
  return map;
}

// REPLACES the content of every store the backup contains. Stores the backup does not contain are left as they are.
// A safety copy of the current data is saved first; if that cannot be saved, nothing is restored.
export async function restoreReplace(obj) {
  const v = validateBackup(obj);
  if (!v.ok) throw new Error(v.error);
  const snapshot = await createBackup({ includeFiles: true });
  try {
    await dbPut('restorePoints', { id: 'last', createdAt: Date.now(), counts: snapshot.counts, json: JSON.stringify(snapshot) });
  } catch (e) {
    throw new Error('A safety copy of your current data could not be saved (the browser may be out of space), so nothing was restored.');
  }
  await dbReplaceAll(toStoreMap(obj));
  return v.info;
}

export async function getRestorePoint() {
  const r = await dbGet('restorePoints', 'last');
  return r ? { createdAt: r.createdAt, counts: r.counts } : null;
}
// Puts back what was on the device before the last restore.
export async function undoRestore() {
  const r = await dbGet('restorePoints', 'last');
  if (!r) throw new Error('There is no restore to undo.');
  const parsed = parseBackupText(r.json);
  if (!parsed.ok) throw new Error('The safety copy is damaged: ' + parsed.error);
  await dbReplaceAll(toStoreMap(parsed.backup));
  await dbDelete('restorePoints', 'last');
  return parsed.info;
}

// ---------------------------------------------------------------- storage
export async function storageInfo() {
  const out = { supported: false, usage: null, quota: null, persisted: null };
  try {
    if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); out.supported = true; out.usage = e.usage ?? null; out.quota = e.quota ?? null; }
    if (navigator.storage && navigator.storage.persisted) out.persisted = await navigator.storage.persisted();
  } catch (e) { /* unsupported */ }
  return out;
}
export async function storeCounts() {
  const out = {};
  for (const s of BACKUP_STORES) out[s] = (await dbGetAll(s)).length;
  return out;
}
