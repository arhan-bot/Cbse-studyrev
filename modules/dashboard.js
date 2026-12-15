import { boxCounts } from '../data/flashcards.js';
import { listGoals, listTasks } from '../data/planner.js';
import { plDateKey, plDaysBetween, plNiceDate } from '../data/plan-calc.js';
import { esc } from '../shell/util.js';
import { loadProgress } from '../data/stats.js';
import { searchBox, wireSearch } from './progress.js';
import { backupNudge, wireBackupNudge } from './manage.js';

// Fixed dashboard layout, identical for every student (spec 5.2).
// Phase 1 has no study data yet, so every panel shows an honest empty state, not demo data.
const card = (cls, title, body) => `<section class="card ${cls}" aria-labelledby="h-${title.replace(/\W+/g, '-')}"><h2 id="h-${title.replace(/\W+/g, '-')}">${title}</h2>${body}</section>`;

export async function renderDashboard(el) {
  const c = await boxCounts();
  const P = await loadProgress();
  const nudge = await backupNudge();
  const today = plDateKey(), goals = (await listGoals({ upcomingFrom: today })).slice(0, 3), todays = await listTasks({ from: today, to: today });
  el.innerHTML = `
    <header class="page-head">
      <h1>Dashboard</h1>
      <p>Your revision at a glance.</p>
    </header>
    ${searchBox()}
    ${nudge}
    <div class="dash-grid">
      ${card('span-8', 'Study progress', `
        <div class="meter" role="progressbar" aria-label="Overall study progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${P.overall.pct ?? 0}"><span style="width:${P.overall.pct ?? 0}%"></span></div>
        ${P.overall.enough ? `<p class="sub">${P.overall.pct}% mastery across ${P.overall.total} cards. <a href="#/progress">Open Progress</a></p>` : `<p class="empty">${P.chapters.length ? 'Not enough cards yet to show mastery.' : 'No chapters tracked yet.'}</p>`}`)}
      ${card('', 'Study streak', `
        <p class="big">${P.streak.current} ${P.streak.current === 1 ? 'day' : 'days'}</p>
        <p class="sub">${P.streak.best > 0 ? 'Best: ' + P.streak.best + (P.streak.best === 1 ? ' day.' : ' days.') : 'Revise on consecutive days to build a streak.'}</p>`)}
      ${card('', 'Daily study goals', `
        <p class="empty">No daily goals set. You can set your own targets later.</p>`)}
      ${card('', 'Flashcards to revise', `
        <p class="big">${c[1]}</p>
        <p class="sub">${c.total ? 'in Box 1, needing frequent revision' : 'No flashcards yet.'}</p>`)}
      ${card('', 'Flashcard boxes', `
        <div class="boxes">
          <div class="box b1"><p class="big">${c[1]}</p><p class="sub">Box 1</p></div>
          <div class="box b2"><p class="big">${c[2]}</p><p class="sub">Box 2</p></div>
          <div class="box b3"><p class="big">${c[3]}</p><p class="sub">Box 3</p></div>
        </div>`)}
      ${card('', 'Points and achievements', `
        <p class="big">${P.points} ${P.points === 1 ? 'point' : 'points'}</p>
        <p class="sub">${P.earned ? P.earned + ' of ' + P.badges.length + ' badges earned. ' : 'No badges earned yet. '}<a href="#/progress/badges">Details</a></p>`)}
      ${card('', 'Upcoming examinations', `
        ${goals.length ? `<ul class="list">${goals.map((g) => { const d = plDaysBetween(today, g.date); return `<li class="row"><div class="row-main plain"><span class="row-title">${esc(g.name)}</span><span class="sub">${esc(plNiceDate(g.date))} · ${d === 0 ? 'today' : d === 1 ? 'tomorrow' : d + ' days left'}</span></div></li>`; }).join('')}</ul>` : '<p class="empty">No examinations added.</p>'}`)}
      ${card('', "Today's study tasks", `
        ${todays.length ? `<p class="big">${todays.filter((t) => t.status === 'done').length} / ${todays.length}</p><p class="sub">done today. <a href="#/planner">Open the planner</a></p>` : '<p class="empty">No tasks for today.</p>'}`)}
      ${card('', 'Weekly performance', `
        ${(() => { const w = P.week.current; return w.answers ? `<p class="big">${w.answers}</p><p class="sub">cards answered${w.accuracy !== null ? ', ' + w.accuracy + '% correct' : ''}, on ${w.activeDays} of 7 days. <a href="#/progress/week">Weekly report</a></p>` : '<p class="empty">No revision this week.</p>'; })()}`)}
      ${card('span-12', 'Chapter progress', `
        ${P.chapters.length ? `<ul class="list">${P.chapters.filter((c) => c.enough).slice(0, 6).map((c) => `<li class="row"><a class="row-main" href="#/chapters/${encodeURIComponent(c.subjectId)}/${encodeURIComponent(c.chapterId)}"><span class="row-title">${esc(c.title)}</span><span class="sub">${c.pct}% mastery · ${c.total} cards</span></a></li>`).join('') || '<li class="empty">No chapter has enough cards yet.</li>'}</ul><p class="sub"><a href="#/progress">All chapters and weak chapters</a></p>` : '<p class="empty">Chapters will appear here once subjects are set up.</p>'}`)}
    </div>`;
  wireSearch(el);
  wireBackupNudge(el);
}
