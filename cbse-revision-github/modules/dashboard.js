import { boxCounts } from '../data/flashcards.js';

// Fixed dashboard layout, identical for every student (spec 5.2).
// Phase 1 has no study data yet, so every panel shows an honest empty state, not demo data.
const card = (cls, title, body) => `<section class="card ${cls}" aria-labelledby="h-${title.replace(/\W+/g, '-')}"><h2 id="h-${title.replace(/\W+/g, '-')}">${title}</h2>${body}</section>`;

export async function renderDashboard(el) {
  const c = await boxCounts();
  el.innerHTML = `
    <header class="page-head">
      <h1>Dashboard</h1>
      <p>Your revision at a glance.</p>
    </header>
    <div class="dash-grid">
      ${card('span-8', 'Study progress', `
        <div class="meter" role="progressbar" aria-label="Overall study progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span></span></div>
        <p class="empty">No chapters tracked yet.</p>`)}
      ${card('', 'Study streak', `
        <p class="big">0 days</p>
        <p class="sub">Revise on consecutive days to build a streak.</p>`)}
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
        <p class="big">0 points</p>
        <p class="sub">No badges earned yet.</p>`)}
      ${card('', 'Upcoming examinations', `
        <p class="empty">No examinations added.</p>`)}
      ${card('', "Today's study tasks", `
        <p class="empty">No tasks for today.</p>`)}
      ${card('', 'Weekly performance', `
        <p class="empty">No revision this week.</p>`)}
      ${card('span-12', 'Chapter progress', `
        <p class="empty">Chapters will appear here once subjects are set up.</p>`)}
    </div>`;
}
