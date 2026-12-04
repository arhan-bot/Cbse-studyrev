import { dbGet, dbGetAll, dbPut } from './db.js';
import { CURRICULUM_SESSION } from './curriculum.js';

export const DEFAULTS = {
  theme: null,       // 'light' | 'dark'; null means not chosen yet, so use the device preference
  textScale: 1,      // 0.9 to 1.5
  classLevel: null,  // '11' | '12'; null until the student chooses
  session: CURRICULUM_SESSION,
  cardFontSize: 'medium', // 'small' | 'medium' | 'large' | 'xlarge'
  cardAlign: 'left',      // 'left' | 'center'
  aiProvider: 'auto',     // 'auto' | provider id
  inkPenOnly: false,      // handwriting: ignore finger and palm, draw with Pencil or mouse only
};

let cache = { ...DEFAULTS };

export async function loadSettings() {
  const rows = await dbGetAll('settings');
  cache = { ...DEFAULTS };
  for (const row of rows) cache[row.key] = row.value;
  return cache;
}

export function getSetting(key) {
  return cache[key];
}

export async function setSetting(key, value) {
  cache[key] = value;
  await dbPut('settings', { key, value, updatedAt: Date.now() });
  applySettings();
}

export function currentTheme() {
  if (cache.theme) return cache.theme;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applySettings() {
  const theme = currentTheme();
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.setProperty('--text-scale', cache.textScale);
  root.dataset.cardSize = cache.cardFontSize;
  root.dataset.cardAlign = cache.cardAlign;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = theme === 'dark' ? '#121620' : '#f4f5f7';
  try {
    localStorage.setItem('theme-cache', theme);
    localStorage.setItem('text-scale-cache', String(cache.textScale));
  } catch (e) { /* first-paint cache only */ }
}

// Used by tests and later by backup/restore.
export async function readRawSetting(key) {
  return dbGet('settings', key);
}
