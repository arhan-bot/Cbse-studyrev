// Bump CACHE_VERSION whenever any precached file changes.
const CACHE_VERSION = 'v20';
const CACHE = `cbse-revision-${CACHE_VERSION}`;

const PRECACHE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'styles/base.css',
  'styles/layout.css',
  'styles/components.css',
  'styles/polish.css',
  'fonts/inter-latin-wght-normal.woff2',
  'fonts/inter-latin-ext-wght-normal.woff2',
  'fonts/lora-latin-wght-normal.woff2',
  'fonts/lora-latin-ext-wght-normal.woff2',
  'shell/app.js',
  'shell/nav.js',
  'shell/updates.js',
  'shell/util.js',
  'shell/math.js',
  'data/db.js',
  'data/settings.js',
  'data/curriculum.js',
  'data/curriculum-store.js',
  'data/leitner.js',
  'data/flashcards.js',
  'modules/dashboard.js',
  'modules/settings.js',
  'modules/subjects.js',
  'modules/chapters.js',
  'modules/card-form.js',
  'modules/revise.js',
  'modules/flashcards.js',
  'modules/placeholder.js',
  'import/zip.js',
  'import/csv.js',
  'import/text.js',
  'import/docx.js',
  'import/pptx.js',
  'import/xlsx.js',
  'import/pdf.js',
  'import/ocr.js',
  'import/pdf-extract.js',
  'import/extract.js',
  'ai/similarity.js',
  'ai/organise.js',
  'ai/providers.js',
  'ai/generate.js',
  'ai/coach.js',
  'ai/notes-ai.js',
  'data/note-feedback.js',
  'modules/notes-assistant.js',
  'modules/questions.js',
  'modules/answers.js',
  'modules/exams.js',
  'modules/planner.js',
  'modules/planner-more.js',
  'data/recycle.js',
  'data/backup.js',
  'data/integrity.js',
  'modules/manage.js',
  'data/stats-calc.js',
  'data/stats.js',
  'modules/progress.js',
  'data/planner.js',
  'data/plan-calc.js',
  'shell/reminders.js',
  'modules/exam-run.js',
  'data/exams.js',
  'data/exam-calc.js',
  'data/questions.js',
  'ai/answer-ai.js',
  'data/imports.js',
  'data/export.js',
  'data/notes.js',
  'shell/note-text.js',
  'shell/ink-draw.js',
  'modules/ink-editor.js',
  'modules/diagram-editor.js',
  'modules/notes.js',
  'data/formula-find.js',
  'data/formulas.js',
  'modules/formulas.js',
  'modules/pdf-import.js',
  'modules/import.js',
  'icons/icon.svg',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  // No skipWaiting here: the app asks the student before an update is applied.
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('cbse-revision-') && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

// Cache-first for the app's own files; network fallback; navigations fall back to the cached shell.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  event.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const res = await fetch(req);
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    } catch (err) {
      if (req.mode === 'navigate') {
        const shell = await caches.match('index.html');
        if (shell) return shell;
      }
      throw err;
    }
  })());
});
