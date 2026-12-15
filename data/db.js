// IndexedDB layer. All schema changes go through MIGRATIONS so upgrades never drop data.
export const DB_NAME = 'cbse-revision';
export const DB_VERSION = 11;

// Each migration only ADDS stores or indexes. Never delete or recreate a store with data in it.
const MIGRATIONS = {
  1(db) {
    db.createObjectStore('meta', { keyPath: 'key' });
    db.createObjectStore('settings', { keyPath: 'key' });

    const subjects = db.createObjectStore('subjects', { keyPath: 'id' });
    subjects.createIndex('byClass', 'classLevel');

    const chapters = db.createObjectStore('chapters', { keyPath: 'id' });
    chapters.createIndex('bySubject', 'subjectId');

    const topics = db.createObjectStore('topics', { keyPath: 'id' });
    topics.createIndex('byChapter', 'chapterId');
  },
  // Phase 2: curriculum records carry a source ('official' | 'custom'). Add indexes only; existing data is untouched.
  2(db, tx) {
    for (const name of ['subjects', 'chapters', 'topics']) {
      tx.objectStore(name).createIndex('bySource', 'source');
    }
  },
  // Phase 3: flashcards and their revision attempts. Attempts are history and are never deleted.
  3(db) {
    const cards = db.createObjectStore('flashcards', { keyPath: 'id' });
    cards.createIndex('byChapter', 'chapterId');
    cards.createIndex('bySubject', 'subjectId');
    cards.createIndex('byBox', 'box');
    cards.createIndex('byStatus', 'status');
    const attempts = db.createObjectStore('attempts', { keyPath: 'id' });
    attempts.createIndex('byCard', 'cardId');
    attempts.createIndex('bySession', 'sessionId');
  },
  // Phase 4: imported study material. The original file and the extracted text are stored separately,
  // so the original can be deleted without losing the extracted content. Drafts are generated cards
  // waiting for the student's approval; they are NOT flashcards until approved.
  4(db) {
    db.createObjectStore('imports', { keyPath: 'id' });
    db.createObjectStore('importFiles', { keyPath: 'id' });
    db.createObjectStore('extracts', { keyPath: 'id' }).createIndex('byImport', 'importId');
    db.createObjectStore('drafts', { keyPath: 'id' });
  },
  // Phase 5: notes (typed text, handwriting, images and diagrams in blocks). Only adds a store.
  5(db) {
    const notes = db.createObjectStore('notes', { keyPath: 'id' });
    notes.createIndex('bySubject', 'subjectId');
    notes.createIndex('byChapter', 'chapterId');
  },
  // Phase 6: the Formula Library. Only adds a store.
  6(db) {
    const formulas = db.createObjectStore('formulas', { keyPath: 'id' });
    formulas.createIndex('bySubject', 'subjectId');
    formulas.createIndex('byChapter', 'chapterId');
  },
  // Phase 6: the student's thumbs up/down on AI-made notes, kept on this device. Only adds a store.
  7(db) {
    db.createObjectStore('noteFeedback', { keyPath: 'id' }).createIndex('byStyle', 'style');
  },
  // Phase 7: the Question Bank and the student's answer attempts (history, never deleted). Only adds stores.
  8(db) {
    const q = db.createObjectStore('questions', { keyPath: 'id' });
    q.createIndex('bySubject', 'subjectId'); q.createIndex('byChapter', 'chapterId');
    db.createObjectStore('questionAnswers', { keyPath: 'id' }).createIndex('byQuestion', 'questionId');
  },
  // Phase 8: Examination mode. Papers the student builds, and every test attempt (history, never deleted). Only adds stores.
  9(db) {
    db.createObjectStore('examPapers', { keyPath: 'id' }).createIndex('bySubject', 'subjectId');
    const a = db.createObjectStore('examAttempts', { keyPath: 'id' });
    a.createIndex('bySubject', 'subjectId'); a.createIndex('byPaper', 'paperId');
  },
  // Phase 9: Study Planner. Availability and settings, school timetable, exam goals, study tasks, Pomodoro log. Only adds stores.
  10(db) {
    db.createObjectStore('planConfig', { keyPath: 'id' });
    db.createObjectStore('timetable', { keyPath: 'id' });
    db.createObjectStore('planGoals', { keyPath: 'id' });
    db.createObjectStore('planTasks', { keyPath: 'id' }).createIndex('byDate', 'date');
    db.createObjectStore('pomodoroLog', { keyPath: 'id' });
  },
  // Phase 11: a safety copy of everything, taken just before a backup is restored, so the restore can be undone. Only adds a store.
  11(db) {
    db.createObjectStore('restorePoints', { keyPath: 'id' });
  },
};

let dbPromise = null;

// If the browser blocks or hangs IndexedDB (for example a local file opened in some Safari views),
// the app switches to a temporary in-memory store so it still opens. Nothing is saved in that mode.
let memoryMode = false;
const memory = {};
const INDEX_FIELD = {
  byClass: 'classLevel', bySubject: 'subjectId', byChapter: 'chapterId', bySource: 'source',
  byBox: 'box', byStatus: 'status', byCard: 'cardId', bySession: 'sessionId', byImport: 'importId', byQuestion: 'questionId', byPaper: 'paperId', byDate: 'date',
};
export const isMemoryMode = () => memoryMode;
export function enableMemoryMode() { memoryMode = true; }
const memStore = (name) => (memory[name] ||= new Map());

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Local storage did not respond.')), 4000);
    const done = (fn) => (v) => { clearTimeout(timer); fn(v); };
    resolve = done(resolve); reject = done(reject);
    if (!('indexedDB' in window)) {
      reject(new Error('This browser does not support local storage (IndexedDB).'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = req.result;
      for (let v = event.oldVersion + 1; v <= event.newVersion; v++) {
        if (!MIGRATIONS[v]) throw new Error('Missing migration for version ' + v);
        MIGRATIONS[v](db, req.transaction);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // Another tab is upgrading the schema: close so it is not blocked.
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Close other tabs of this app, then reload.'));
  });
  return dbPromise;
}

function wrap(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function dbGet(store, key) {
  if (memoryMode) return memStore(store).get(key);
  const db = await openDB();
  return wrap(db.transaction(store).objectStore(store).get(key));
}

export async function dbGetAll(store) {
  if (memoryMode) return [...memStore(store).values()];
  const db = await openDB();
  return wrap(db.transaction(store).objectStore(store).getAll());
}

export async function dbGetByIndex(store, index, key) {
  if (memoryMode) return [...memStore(store).values()].filter((r) => r[INDEX_FIELD[index]] === key);
  const db = await openDB();
  return wrap(db.transaction(store).objectStore(store).index(index).getAll(key));
}

export async function dbGetAllKeys(store) {
  if (memoryMode) return [...memStore(store).keys()];
  const db = await openDB();
  return wrap(db.transaction(store).objectStore(store).getAllKeys());
}

// Write many records in one transaction.
export async function dbPutMany(store, values) {
  if (!values.length) return;
  if (memoryMode) { for (const v of values) memStore(store).set(v.id ?? v.key, v); return; }
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  for (const v of values) os.put(v);
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// Writes several records, possibly in different stores, as ONE all-or-nothing transaction.
// Used when an answer must update the card and add its attempt together.
export async function dbPutAcross(entries) {
  if (memoryMode) { for (const [store, v] of entries) memStore(store).set(v.id ?? v.key, v); return; }
  const db = await openDB();
  const names = [...new Set(entries.map((e) => e[0]))];
  const tx = db.transaction(names, 'readwrite');
  for (const [store, v] of entries) tx.objectStore(store).put(v);
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// Permanent removal of one record. Used ONLY for the original uploaded file the student chose to delete.
export async function dbDelete(store, key) {
  if (memoryMode) { memStore(store).delete(key); return; }
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function dbPut(store, value) {
  if (memoryMode) { memStore(store).set(value.id ?? value.key, value); return value; }
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(value);
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(value);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// Stable identifiers for all records.
export function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

// Ask the browser not to evict our data under storage pressure. Best effort.
export async function requestPersistence() {
  try {
    if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
  } catch (e) { /* ignore */ }
  return false;
}

// Replaces the whole content of several stores in ONE all-or-nothing transaction (used only by restore).
// map: { storeName: [records] }. If anything fails, nothing is changed.
export async function dbReplaceAll(map) {
  const names = Object.keys(map);
  if (!names.length) return;
  if (memoryMode) { for (const n of names) { const m = memStore(n); m.clear(); for (const v of map[n]) m.set(v.id ?? v.key, v); } return; }
  const db = await openDB();
  const tx = db.transaction(names, 'readwrite');
  try {
    for (const n of names) { const os = tx.objectStore(n); os.clear(); for (const v of map[n]) os.put(v); }
  } catch (e) {   // a record the browser cannot store: cancel everything, so nothing is half-restored
    try { tx.abort(); } catch (x) { /* already finished */ }
    throw e;
  }
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('The restore was stopped and nothing was changed.'));
  });
}
