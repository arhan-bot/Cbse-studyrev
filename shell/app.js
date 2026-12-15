import { openDB, requestPersistence, enableMemoryMode } from '../data/db.js';
import { loadSettings, applySettings } from '../data/settings.js';
import { seedCurriculum } from '../data/curriculum-store.js';
import { SECTIONS, MORE_ICON } from './nav.js';
import { registerServiceWorker } from './updates.js';
import { renderDashboard } from '../modules/dashboard.js';
import { renderSettings } from '../modules/settings.js';
import { renderSubjects } from '../modules/subjects.js';
import { renderChapters } from '../modules/chapters.js';
import { renderFlashcards } from '../modules/flashcards.js';
import { renderData } from '../modules/import.js';
import { renderNotes } from '../modules/notes.js';
import { renderFormulas } from '../modules/formulas.js';
import { renderQuestions } from '../modules/questions.js';
import { renderAnswers } from '../modules/answers.js';
import { renderExams } from '../modules/exams.js';
import { renderPlanner } from '../modules/planner.js';
import { renderProgress } from '../modules/progress.js';
import { startReminders } from './reminders.js';
import { initUndo } from '../modules/manage.js';
import { purgeExpired } from '../data/recycle.js';
import { renderPlaceholder } from '../modules/placeholder.js';

const main = document.getElementById('main');
const sidebar = document.getElementById('sidebar');
const tabbar = document.getElementById('tabbar');
const moreSheet = document.getElementById('more-sheet');
const moreList = document.getElementById('more-list');

const RENDERERS = {
  dashboard: renderDashboard,
  subjects: renderSubjects,
  chapters: renderChapters,
  flashcards: renderFlashcards,
  data: renderData,
  notes: renderNotes,
  formulas: renderFormulas,
  questions: renderQuestions,
  answers: renderAnswers,
  exams: renderExams,
  planner: renderPlanner,
  progress: renderProgress,
  settings: renderSettings,
};

function parseHash() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch (e) { return p; } });
  const id = parts[0] || 'dashboard';
  return SECTIONS.some((s) => s.id === id) ? { id, params: parts.slice(1) } : { id: 'dashboard', params: [] };
}

function buildNav() {
  const brand = '<div class="brand">CBSE Revision</div>';
  const items = SECTIONS.map((s) =>
    `<li><a class="nav-link" href="#/${s.id}" data-id="${s.id}">${s.icon}<span>${s.label}</span></a></li>`
  ).join('');
  sidebar.innerHTML = `${brand}<ul class="nav-list">${items}</ul>`;

  const quick = SECTIONS.filter((s) => s.quick).map((s) =>
    `<a class="tab" href="#/${s.id}" data-id="${s.id}">${s.icon}<span>${s.short}</span></a>`
  ).join('');
  tabbar.innerHTML = `${quick}<button type="button" class="tab" id="more-btn" aria-haspopup="dialog">${MORE_ICON}<span>More</span></button>`;

  moreList.innerHTML = SECTIONS.map((s) =>
    `<a class="nav-link" href="#/${s.id}" data-id="${s.id}">${s.icon}<span>${s.label}</span></a>`
  ).join('');

  document.getElementById('more-btn').addEventListener('click', () => moreSheet.showModal());
  document.getElementById('more-close').addEventListener('click', () => moreSheet.close());
  moreList.addEventListener('click', () => moreSheet.close());
  moreSheet.addEventListener('click', (e) => { if (e.target === moreSheet) moreSheet.close(); });
}

function markCurrent(id) {
  document.querySelectorAll('[data-id]').forEach((el) => {
    if (el.dataset.id === id) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });
  const moreBtn = document.getElementById('more-btn');
  const isQuick = SECTIONS.find((s) => s.id === id)?.quick;
  if (moreBtn) {
    if (!isQuick) moreBtn.setAttribute('aria-current', 'page');
    else moreBtn.removeAttribute('aria-current');
  }
}

async function route() {
  const { id, params } = parseHash();
  const section = SECTIONS.find((s) => s.id === id);
  markCurrent(id);
  document.title = `${section.label} · CBSE Revision`;
  // Each page renders into its own fresh container. A slow render from a page the student has already
  // left can then only touch its own detached container, never the page now on screen.
  const view = document.createElement('div');
  main.replaceChildren(view);
  const render = RENDERERS[id] || ((el) => renderPlaceholder(el, section));
  try {
    await render(view, section, params);
  } catch (err) {
    console.error(err);
    view.innerHTML = '<div class="card"><h2>Something went wrong</h2><p class="empty">This page could not load. Reload the app. Your saved data has not been changed.</p></div>';
  }
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

async function start() {
  buildNav();
  let saving = true;
  try {
    await openDB();
    requestPersistence();
  } catch (err) {
    console.error(err);
    enableMemoryMode();
    saving = false;
  }
  try {
    await loadSettings();
    applySettings();
    await seedCurriculum();
  } catch (err) {
    console.error(err);
    main.innerHTML = `<div class="card"><h2>The app could not start</h2><p class="empty">${String(err.message || err)}</p></div>`;
    window.__appStarted = true;
    return;
  }
  if (!saving) {
    const region = document.getElementById('banner-region');
    const note = document.createElement('div');
    note.className = 'banner'; note.setAttribute('role', 'alert');
    note.textContent = 'This browser is blocking storage, so changes will NOT be saved. Open the app from a web address instead of a local file.';
    region.appendChild(note);
  }
  try { await purgeExpired(); } catch (err) { console.warn('Bin clean-up skipped:', err); }
  window.addEventListener('hashchange', route);
  initUndo();
  await route();
  window.__appStarted = true;
  registerServiceWorker();
  startReminders();
}

start();
