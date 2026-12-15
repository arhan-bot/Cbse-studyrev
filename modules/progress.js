// Progress and Reports (Phase 10): overview, weekly report, badges and search. All numbers come from the saved history.
import { loadProgress, searchEverything } from '../data/stats.js';
import { POINT_RULES, MASTERY_MIN_CARDS, WEAK_BELOW } from '../data/stats-calc.js';
import { plNiceDate } from '../data/plan-calc.js';
import { esc, href } from '../shell/util.js';

const meter = (p, label) => `<div class="meter" role="progressbar" aria-label="${esc(label)}" aria-valuemin="0" aria-valuenow="${p ?? 0}" aria-valuemax="100"><span style="width:${p ?? 0}%"></span></div>`;
const days = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;
const pctText = (p) => (p === null || p === undefined ? '—' : p + '%');

export const searchBox = (value = '') => `<form class="pg-search" role="search" data-search-form>
  <label class="visually-hidden" for="pg-q">Search everything</label>
  <input type="search" id="pg-q" name="q" value="${esc(value)}" placeholder="Search cards, notes, questions, formulas, chapters" style="min-height:44px" autocomplete="off">
  <button class="btn" type="submit">Search</button></form>`;

export function wireSearch(el) {
  el.querySelectorAll('[data-search-form]').forEach((f) => f.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = new FormData(f).get('q').toString().trim();
    if (q) location.hash = '#/progress/search/' + encodeURIComponent(q);
  }));
}

const nav = (page) => `<nav class="pg-nav" aria-label="Progress pages">${[['', 'Overview'], ['week', 'Weekly report'], ['badges', 'Points and badges']].map(([id, l]) =>
  `<a class="${(page || '') === id ? 'btn' : 'btn-quiet'}" href="#/progress${id ? '/' + id : ''}" ${(page || '') === id ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`;

export async function renderProgress(el, section, params = []) {
  const [page, arg] = params;
  if (page === 'search') return renderSearch(el, arg || '');
  const P = await loadProgress();
  if (page === 'week') return renderWeek(el, P);
  if (page === 'badges') return renderBadges(el, P);
  return renderProgressOverview(el, P);
}

function masteryRow(c) {
  const note = c.enough ? `${c.pct}% mastery` : `Not enough cards yet (${c.total} of ${MASTERY_MIN_CARDS})`;
  return `<li class="row"><a class="row-main" href="${href('chapters', c.subjectId, c.chapterId)}"><span class="row-title">${esc(c.title)}</span>
    <span class="sub">${esc(note)} · ${c.total} ${c.total === 1 ? 'card' : 'cards'} (Box 1: ${c.b1}, Box 2: ${c.b2}, Box 3: ${c.b3})${c.answers ? ` · ${c.accuracy}% correct over ${c.answers} answers` : ''}</span>
    ${c.enough ? meter(c.pct, 'Mastery of ' + c.title) : ''}</a></li>`;
}

function renderProgressOverview(el, P) {
  const o = P.overall;
  const bySubject = new Map();
  for (const c of P.chapters) { const k = c.subjectName + (c.subjectId ? '' : ''); if (!bySubject.has(c.subjectId)) bySubject.set(c.subjectId, { name: c.subjectName, rows: [] }); bySubject.get(c.subjectId).rows.push(c); }
  el.innerHTML = `
    <header class="page-head"><h1>Progress and Reports</h1><p>How your revision is going, worked out from your saved history on this device.</p></header>
    ${nav('')}${searchBox()}
    <div class="dash-grid">
      <section class="card span-8"><h2>Overall mastery</h2>
        ${o.enough ? `<p class="big">${o.pct}%</p>${meter(o.pct, 'Overall mastery')}<p class="sub">Box 3 cards count fully, Box 2 cards count half, Box 1 cards count zero, across ${o.total} active cards.</p>` : `<p class="empty">Not enough cards yet. Mastery shows once you have at least ${MASTERY_MIN_CARDS} active flashcards.</p>`}</section>
      <section class="card"><h2>Study streak</h2><p class="big">${days(P.streak.current)}</p><p class="sub">Best: ${days(P.streak.best)}. A day counts when you answer a flashcard, save a written answer or finish a test.</p></section>
      <section class="card"><h2>Points</h2><p class="big">${P.points}</p><p class="sub">${P.earned} of ${P.badges.length} badges earned. <a href="#/progress/badges">See how points work</a></p></section>
    </div>
    <section class="card"><h2>Weak chapters</h2>
      ${P.weak.length ? `<p class="sub">Chapters with at least ${MASTERY_MIN_CARDS} cards and mastery under ${WEAK_BELOW}%, lowest first.</p><ul class="list">${P.weak.slice(0, 10).map(masteryRow).join('')}</ul>` : `<p class="empty">${P.chapters.some((c) => c.enough) ? 'No weak chapters right now.' : 'No chapter has enough cards to judge yet.'}</p>`}</section>
    <section class="card"><h2>Chapter mastery</h2>
      ${P.chapters.length ? [...bySubject.values()].map((g) => `<h3>${esc(g.name)}</h3><ul class="list">${g.rows.map(masteryRow).join('')}</ul>`).join('') : '<p class="empty">Chapters appear here once they have flashcards.</p>'}</section>
    <section class="card"><h2>Subject statistics</h2>
      ${P.subjects.length ? `<div class="pg-scroll"><table class="pg-table"><thead><tr><th>Subject</th><th>Cards</th><th>Mastery</th><th>Answers</th><th>Correct</th><th>Tests</th><th>Test average</th></tr></thead><tbody>
        ${P.subjects.map((s) => `<tr><td>${esc(s.name)}${s.classLevel ? ' (Class ' + esc(s.classLevel) + ')' : ''}</td><td>${s.cards}</td><td>${pctText(s.pct)}</td><td>${s.answers}</td><td>${pctText(s.accuracy)}</td><td>${s.tests}</td><td>${pctText(s.testAverage)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Nothing to show yet.</p>'}</section>`;
  wireSearch(el);
}

const delta = (a, b, unit = '') => (b === null || a === null ? '' : a === b ? ' (same as last week)' : ` (${a > b ? '+' : ''}${a - b}${unit} from last week)`);

function renderWeek(el, P) {
  const c = P.week.current, p = P.week.previous, w = P.week.weakestChapter;
  const chTitle = w ? (P.chapters.find((x) => x.chapterId === w.chapterId)?.title || 'A chapter') : '';
  const any = c.answers || c.tests || c.writtenAnswers || c.tasksDone || c.focusMin || c.cardsCreated;
  const line = (label, v, extra = '') => `<li class="row"><div class="row-main plain"><span class="row-title">${esc(label)}</span><span class="sub">${esc(String(v))}${esc(extra)}</span></div></li>`;
  el.innerHTML = `
    <header class="page-head"><h1>Weekly report</h1><p>${esc(plNiceDate(c.from))} to ${esc(plNiceDate(c.to))}</p></header>
    ${nav('week')}
    <section class="card" id="week-report"><h2>This week</h2>
      ${any ? `<ul class="list">
        ${line('Flashcards answered', c.answers, delta(c.answers, p.answers))}
        ${line('Answered correctly', c.accuracy === null ? 'No answers' : c.accuracy + '%', c.accuracy !== null && p.accuracy !== null ? delta(c.accuracy, p.accuracy, ' points') : '')}
        ${line('Days you revised', c.activeDays + ' of 7', delta(c.activeDays, p.activeDays))}
        ${line('Cards moved up a box', c.movedUp)}${line('Cards moved down a box', c.movedDown)}
        ${line('Tests finished', c.tests, delta(c.tests, p.tests))}${line('Written answers saved', c.writtenAnswers)}
        ${line('Planner tasks done', c.tasksDone, delta(c.tasksDone, p.tasksDone))}${line('Focus time', c.focusMin + ' minutes')}${line('New flashcards made', c.cardsCreated)}</ul>
        ${w ? `<p class="sub">Lowest accuracy this week: <strong>${esc(chTitle)}</strong>, ${w.accuracy}% correct over ${w.n} answers.</p>` : ''}`
        : '<p class="empty">No revision this week.</p>'}</section>
    <p><button type="button" class="btn-quiet" id="pg-print">Print this report</button></p>`;
  el.querySelector('#pg-print').addEventListener('click', () => window.print());
}

function renderBadges(el, P) {
  el.innerHTML = `
    <header class="page-head"><h1>Points and badges</h1><p>${P.points} points · ${P.earned} of ${P.badges.length} badges earned</p></header>
    ${nav('badges')}
    <section class="card"><h2>Badges</h2><ul class="list">${P.badges.map((b) => `<li class="row"><div class="row-main plain"><span class="row-title">${esc(b.title)} ${b.earned ? '<span class="badge official">Earned</span>' : '<span class="badge">Not yet</span>'}</span>
      <span class="sub">${esc(b.how)}${b.earned ? '' : ` · ${b.have} of ${b.goal}`}</span></div></li>`).join('')}</ul></section>
    <section class="card"><h2>How points are counted</h2><p class="sub">Points and badges are worked out from your saved history each time you open this page. Nothing is stored separately, so nothing is lost or reset.</p>
      <ul class="list">${POINT_RULES.map(([t, n]) => `<li class="row"><div class="row-main plain"><span class="row-title">${esc(t)}</span><span class="sub">${n} ${n === 1 ? 'point' : 'points'}</span></div></li>`).join('')}</ul></section>`;
}

async function renderSearch(el, q) {
  el.innerHTML = `<header class="page-head"><h1>Search</h1></header>${nav('')}${searchBox(q)}<div id="pg-results"><p class="empty">Searching…</p></div>`;
  wireSearch(el);
  const out = el.querySelector('#pg-results');
  const hits = await searchEverything(q);
  if (!hits.length) { out.innerHTML = `<p class="empty">Nothing found for “${esc(q)}”. Try fewer or different words.</p>`; return; }
  out.innerHTML = `<p class="sub">${hits.length}${hits.length === 60 ? '+' : ''} ${hits.length === 1 ? 'result' : 'results'}</p><ul class="list">${hits.map((h) =>
    `<li class="row"><a class="row-main" href="${esc(h.href)}"><span class="row-title">${esc(String(h.title).slice(0, 160))}</span><span class="sub"><span class="badge">${esc(h.kind)}</span> ${esc(h.snippet)}</span></a></li>`).join('')}</ul>`;
}
