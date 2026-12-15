// Backup and restore, Recycle Bin, data health, Undo and the backup reminder (Phase 11). Lives under Import and Export.
import { createBackup, backupFileName, setLastBackup, getLastBackup, parseBackupText, restoreReplace, getRestorePoint, undoRestore, storageInfo, storeCounts, STORE_LABELS } from '../data/backup.js';
import { listBin, restoreFromBin, purgeForever, emptyBin, BIN_RETENTION_DAYS, BIN_STORES, binTitle } from '../data/recycle.js';
import { runIntegrityCheck, fixInvalidBoxes } from '../data/integrity.js';
import { dbGet, dbGetAll, dbPut, isMemoryMode } from '../data/db.js';
import { plDateKey } from '../data/plan-calc.js';
import { showBanner } from '../shell/updates.js';
import { esc } from '../shell/util.js';

const mgCrumbs = (label) => `<nav class="importCrumbs" aria-label="Breadcrumb"><a href="#/data">Import and Export</a><span>›</span><span>${esc(label)}</span></nav>`;
const mb = (n) => (n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const mgWhen = (t) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const rerender = () => window.dispatchEvent(new HashChangeEvent('hashchange'));

export async function renderManage(el, page) {
  if (page === 'bin') return renderBin(el);
  if (page === 'health') return renderHealth(el);
  return renderBackup(el);
}

export const manageLinks = () => `
  <a class="card hub-link" href="#/data/backup"><h2>Backup and restore</h2><p class="sub">Save everything to a file, or restore from one</p></a>
  <a class="card hub-link" href="#/data/bin"><h2>Recycle Bin</h2><p class="sub">Get back things you deleted (kept ${BIN_RETENTION_DAYS} days)</p></a>
  <a class="card hub-link" href="#/data/health"><h2>Data health</h2><p class="sub">Storage space and a check for damaged data</p></a>`;

// ------------------------------------------------------------------ backup and restore, storage
async function renderBackup(el) {
  const [last, rp, st, files] = await Promise.all([getLastBackup(), getRestorePoint(), storageInfo(), dbGetAll('importFiles')]);
  const fileBytes = files.reduce((n, f) => n + (f.bytes?.byteLength || 0), 0);
  const pct = st.supported && st.quota ? Math.min(100, Math.round((st.usage / st.quota) * 100)) : null;
  el.innerHTML = `${mgCrumbs('Backup and restore')}
    <header class="page-head"><h1>Backup and restore</h1><p>Your study data lives only in this browser on this device. A backup file is your safety net.</p></header>
    ${isMemoryMode() ? '<div class="card"><p class="form-error" role="alert">This browser is blocking storage, so nothing is being saved. Open the app from its web address.</p></div>' : ''}
    <section class="card" id="mg-storage"><h2>Storage</h2>
      ${st.supported ? `<p class="big">${mb(st.usage)}</p><div class="meter" role="progressbar" aria-label="Storage used" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct ?? 0}"><span style="width:${Math.max(pct ?? 0, 1)}%"></span></div>
        <p class="sub">used of about ${mb(st.quota)} available to this app (${pct}%).</p>` : '<p class="sub">This browser cannot tell how much space is used.</p>'}
      <p class="sub" id="mg-persist">${st.persisted === true ? 'The browser has promised to keep this data.' : st.persisted === false ? 'The browser has not promised to keep this data. Back up regularly.' : 'Whether the browser will keep this data is unknown.'}</p></section>
    <section class="card"><h2>Save a backup</h2>
      <p class="sub">${last ? 'Last backup file made: ' + esc(mgWhen(last)) + '.' : 'You have not made a backup file yet.'}</p>
      <label class="mg-check"><input type="checkbox" id="mg-files"> Include my original uploaded files${fileBytes ? ` (about ${mb(fileBytes)})` : ''}</label>
      <p class="sub">Leave this off to keep the file small. Your imported text, cards and notes are always included.</p>
      <p><button type="button" class="btn" id="mg-save">Save backup file</button></p>
      <p class="sub" id="mg-save-msg" role="status"></p></section>
    <section class="card"><h2>Restore from a backup</h2>
      <p class="sub"><strong>Restoring replaces everything on this device</strong> with what is in the file. A safety copy of what is here now is kept first, so you can undo.</p>
      <input type="file" id="mg-pick" accept=".json,application/json" aria-label="Choose a backup file"><p class="form-error" id="mg-err" role="alert"></p>
      <div id="mg-summary"></div></section>
    ${rp ? `<section class="card" id="mg-undo"><h2>Undo the last restore</h2><p class="sub">Before the last restore (${esc(mgWhen(rp.createdAt))}) a safety copy was kept. Undoing puts everything back as it was then.</p>
      <p><button type="button" class="btn-quiet" id="mg-undo-btn">Undo the last restore</button></p><p class="form-error" id="mg-undo-err" role="alert"></p></section>` : ''}`;

  const msg = el.querySelector('#mg-save-msg');
  el.querySelector('#mg-save').addEventListener('click', async (e) => {
    e.target.disabled = true; msg.textContent = 'Making the backup…';
    try {
      const b = await createBackup({ includeFiles: el.querySelector('#mg-files').checked });
      const blob = new Blob([JSON.stringify(b)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = backupFileName(); document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      await setLastBackup();
      const total = Object.values(b.counts).reduce((x, y) => x + y, 0);
      msg.textContent = `Backup file made (${total} records, ${mb(blob.size)}). Check that "${backupFileName()}" is in your Downloads or Files app, and keep it somewhere safe.`;
    } catch (err) { msg.textContent = 'The backup could not be made: ' + err.message; }
    e.target.disabled = false;
  });

  const summary = el.querySelector('#mg-summary'), err = el.querySelector('#mg-err');
  el.querySelector('#mg-pick').addEventListener('change', async (e) => {
    err.textContent = ''; summary.innerHTML = '';
    const f = e.target.files[0]; if (!f) return;
    let parsed;
    try { parsed = parseBackupText(await f.text()); } catch (x) { err.textContent = 'This file could not be read.'; return; }
    if (!parsed.ok) { err.textContent = parsed.error; return; }
    const { info, backup } = parsed;
    summary.innerHTML = `<p><strong>This backup was made on ${esc(mgWhen(info.createdAt))}.</strong></p>
      <div class="pg-scroll"><table class="pg-table"><thead><tr><th>What</th><th>In the backup</th><th>On this device now</th></tr></thead><tbody id="mg-rows"></tbody></table></div>
      ${info.includesFiles ? '' : '<p class="sub">Original uploaded files are not in this backup. The ones already on this device are kept.</p>'}
      ${info.unknown.length ? `<p class="sub">Some parts of the file are not used by this version of the app and will be ignored.</p>` : ''}
      <label class="mg-check"><input type="checkbox" id="mg-ok"> I understand this replaces everything on this device</label>
      <p><button type="button" class="btn" id="mg-go" disabled>Replace everything with this backup</button></p><p class="form-error" id="mg-go-err" role="alert"></p>`;
    const now = await storeCounts();
    summary.querySelector('#mg-rows').innerHTML = Object.entries(info.counts).map(([s, n]) => `<tr><td>${esc(STORE_LABELS[s] || s)}</td><td>${n}</td><td>${now[s] ?? 0}</td></tr>`).join('');
    const ok = summary.querySelector('#mg-ok'), go = summary.querySelector('#mg-go');
    ok.addEventListener('change', () => { go.disabled = !ok.checked; });
    go.addEventListener('click', async () => {
      go.disabled = true; const ge = summary.querySelector('#mg-go-err'); ge.textContent = '';
      try {
        await restoreReplace(backup);
        summary.innerHTML = '<p role="status"><strong>Restored.</strong> The app will reload now.</p>';
        setTimeout(() => location.reload(), 900);
      } catch (x) { ge.textContent = x.message; go.disabled = false; }
    });
  });

  const ub = el.querySelector('#mg-undo-btn');
  if (ub) ub.addEventListener('click', async () => {
    if (!confirm('Put everything back as it was before the last restore? What is on this device now will be replaced.')) return;
    ub.disabled = true;
    try { await undoRestore(); el.querySelector('#mg-undo').innerHTML = '<p role="status"><strong>Undone.</strong> The app will reload now.</p>'; setTimeout(() => location.reload(), 900); }
    catch (x) { el.querySelector('#mg-undo-err').textContent = x.message; ub.disabled = false; }
  });
}

// ------------------------------------------------------------------ Recycle Bin
async function renderBin(el) {
  const items = await listBin();
  el.innerHTML = `${mgCrumbs('Recycle Bin')}
    <header class="page-head"><h1>Recycle Bin</h1><p>Things you deleted stay here for ${BIN_RETENTION_DAYS} days. After that they are removed for good. Your revision history is never removed.</p></header>
    ${items.length ? `<p><button type="button" class="btn-quiet" id="bin-empty">Empty the bin</button></p>` : ''}
    <ul class="list" id="bin-list">${items.map((i) => `<li class="row"><div class="row-main plain"><span class="row-title">${esc(i.title)}</span>
      <span class="sub"><span class="badge">${esc(i.kind)}</span> deleted ${esc(mgWhen(i.deletedAt))} · ${i.daysLeft} ${i.daysLeft === 1 ? 'day' : 'days'} left</span></div>
      <span class="row-actions"><button type="button" class="btn-small" data-restore="${esc(i.store)}|${esc(i.id)}">Restore</button>
      <button type="button" class="btn-small" data-forever="${esc(i.store)}|${esc(i.id)}">Delete forever</button></span></li>`).join('') || '<li class="empty">The bin is empty.</li>'}</ul>`;
  const split = (v) => v.split('|');
  el.querySelectorAll('[data-restore]').forEach((b) => b.addEventListener('click', async () => { const [s, id] = split(b.dataset.restore); await restoreFromBin(s, id); renderBin(el); }));
  el.querySelectorAll('[data-forever]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Delete this for good? It cannot be brought back.')) return;
    const [s, id] = split(b.dataset.forever); await purgeForever(s, id); renderBin(el);
  }));
  const em = el.querySelector('#bin-empty');
  if (em) em.addEventListener('click', async () => { if (!confirm(`Delete all ${items.length} items in the bin for good? They cannot be brought back.`)) return; await emptyBin(); renderBin(el); });
}

// ------------------------------------------------------------------ data health
async function renderHealth(el) {
  const r = await runIntegrityCheck();
  el.innerHTML = `${mgCrumbs('Data health')}
    <header class="page-head"><h1>Data health</h1><p>A check for damaged or disconnected data. It only reports. Nothing is changed unless you choose to.</p></header>
    <section class="card"><h2>Result</h2>
      <p class="sub">Checked ${r.checked.flashcards} flashcards, ${r.checked.notes} notes, ${r.checked.formulas} formulas, ${r.checked.questions} questions, ${r.checked.tasks} planner tasks and ${r.checked.tests} tests.</p>
      ${r.issues.length ? `<p><strong>${r.issues.length} ${r.issues.length === 1 ? 'problem' : 'problems'} found.</strong></p>` : '<p id="hl-ok"><strong>No problems found.</strong></p>'}</section>
    ${r.issues.map((i) => `<section class="card hl-issue" data-issue="${esc(i.id)}"><h2>${esc(i.title)} (${i.count})</h2><p class="sub">${esc(i.detail)}</p>
      <ul class="list">${i.items.map((it) => `<li class="row"><a class="row-main" href="${esc(it.href)}"><span class="row-title">${esc(it.label)}</span></a></li>`).join('')}</ul>
      ${i.count > i.items.length ? `<p class="sub">and ${i.count - i.items.length} more.</p>` : ''}
      ${i.fix ? `<p><button type="button" class="btn-quiet" data-fix="${esc(i.fix.action)}">${esc(i.fix.label)}</button></p>` : ''}</section>`).join('')}
    <p><button type="button" class="btn-quiet" id="hl-again">Check again</button></p>`;
  el.querySelector('#hl-again').addEventListener('click', () => renderHealth(el));
  el.querySelectorAll('[data-fix="box1"]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Move every card with a damaged box number to Box 1? Their history is kept.')) return;
    await fixInvalidBoxes(); renderHealth(el);
  }));
}

// ------------------------------------------------------------------ Undo after a delete
let undoEl = null, undoTimer = null;
export function initUndo() {
  window.addEventListener('cbse:deleted', async (e) => {
    const { store, id } = e.detail || {};
    if (!BIN_STORES[store]) return;
    const rec = await dbGet(store, id).catch(() => null);
    if (undoEl) { undoEl.remove(); clearTimeout(undoTimer); }
    const name = rec ? binTitle(store, rec) : BIN_STORES[store].kind;
    undoEl = showBanner(`Deleted “${name.length > 40 ? name.slice(0, 40) + '…' : name}”.`, [{ label: 'Undo', primary: true, onClick: async () => { await restoreFromBin(store, id); rerender(); } }]);
    undoEl.dataset.undo = '1';
    const mine = undoEl;
    undoTimer = setTimeout(() => { mine.remove(); if (undoEl === mine) undoEl = null; }, 8000);
  });
}

// ------------------------------------------------------------------ backup reminder (a card on the Dashboard, never a pop-up over buttons)
export const BACKUP_REMINDER_DAYS = 7;
export async function backupNudge(now = Date.now()) {
  try {
    if (isMemoryMode()) return '';
    const [cards, notes, last, nag] = await Promise.all([dbGetAll('flashcards'), dbGetAll('notes'), getLastBackup(), dbGet('meta', 'backup-nag')]);
    const hasData = cards.some((c) => !c.deletedAt) || notes.some((n) => !n.deletedAt);
    const overdue = !last || now - last > BACKUP_REMINDER_DAYS * 86400000;
    if (!hasData || !overdue || nag?.value === plDateKey(new Date(now))) return '';
    return `<section class="card" id="backup-nudge" role="region" aria-label="Backup reminder"><h2>Back up your data</h2>
      <p class="sub">${last ? `Your last backup is more than ${BACKUP_REMINDER_DAYS} days old.` : 'You have study data but no backup file yet.'} Everything is stored only on this device.</p>
      <p><a class="btn" href="#/data/backup">Back up now</a> <button type="button" class="btn-quiet" data-nudge-later>Later</button></p></section>`;
  } catch (e) { return ''; }   // the reminder is optional
}
export function wireBackupNudge(el, now = Date.now()) {
  const b = el.querySelector('[data-nudge-later]');
  if (b) b.addEventListener('click', async () => { await dbPut('meta', { key: 'backup-nag', value: plDateKey(new Date(now)) }); el.querySelector('#backup-nudge').remove(); });
}
