// Study Planner: pure calculations (no storage, no screens), so every rule can be tested directly.
// Dates are local "YYYY-MM-DD" keys. Times are "HH:MM". Weekdays: 0 = Monday ... 6 = Sunday.

export const PL_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const PL_PRIORITIES = { high: 'High', medium: 'Medium', low: 'Low' };
export const PL_ACTIVITIES = ['Revise flashcards', 'Practise questions', 'Read or write notes', 'Revise flashcards'];
const MIN_SLOT = 15;

export function plToMin(t) { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t ?? '').trim()); if (!m) return NaN; const h = +m[1], mi = +m[2]; return h < 24 && mi < 60 ? h * 60 + mi : NaN; }
export const plFromMin = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
const two = (n) => String(n).padStart(2, '0');
export const plDateKey = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export function plParseKey(key) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key)); if (!m) return null; const d = new Date(+m[1], +m[2] - 1, +m[3]); return d.getFullYear() === +m[1] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d : null; }
export const plValidKey = (key) => !!plParseKey(key);
export function plAddDays(key, n) { const d = plParseKey(key); d.setDate(d.getDate() + n); return plDateKey(d); }
export const plWeekday = (key) => (plParseKey(key).getDay() + 6) % 7;
export const plDaysBetween = (a, b) => Math.round((plParseKey(b) - plParseKey(a)) / 86400000);
export const plNowMin = (d = new Date()) => d.getHours() * 60 + d.getMinutes();
export function plNiceDate(key) { const d = plParseKey(key); return d ? d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : key; }

// ------------------------------------------------------------------ free time
const subtract = (intervals, cut) => intervals.flatMap(([s, e]) => (cut[1] <= s || cut[0] >= e ? [[s, e]] : [[s, Math.max(s, cut[0])], [Math.min(e, cut[1]), e]].filter(([a, b]) => b > a)));
export function plRangeValid(r) { const s = plToMin(r?.start), e = plToMin(r?.end); return Number.isFinite(s) && Number.isFinite(e) && e > s; }
// Hours the student said they can study that day, minus school lessons and anything already planned.
export function plFreeIntervals(dateKey, config, timetable = [], busy = []) {
  const wd = plWeekday(dateKey), ex = config?.exceptions?.[dateKey];
  let free = (ex ?? config?.weekly?.[wd] ?? []).filter(plRangeValid).map((r) => [plToMin(r.start), plToMin(r.end)]).sort((a, b) => a[0] - b[0]);
  const cuts = [...timetable.filter((t) => t.day === wd && !t.deletedAt).map((t) => [plToMin(t.start), plToMin(t.end)]), ...busy.map((b) => [plToMin(b.start), plToMin(b.end)])].filter((c) => Number.isFinite(c[0]) && Number.isFinite(c[1]));
  for (const c of cuts) free = subtract(free, c);
  return free.filter(([s, e]) => e - s >= MIN_SLOT);
}
// Whole study slots of sessionMin minutes inside the free intervals.
export function plSlots(intervals, sessionMin, fromMin = 0) {
  const out = [];
  for (const [s0, e] of intervals) for (let s = Math.max(s0, fromMin); s + sessionMin <= e; s += sessionMin) out.push([s, s + sessionMin]);
  return out;
}
const busyOf = (tasks, date) => tasks.filter((t) => t.date === date && !t.deletedAt).map((t) => ({ start: t.start, end: t.end }));

// ------------------------------------------------------------------ weights
const PW = { high: 3, medium: 2, low: 1 };
// boxFrac: share of the chapter's flashcards that sit in Box 1 (0..1). scorePct: latest test score for the chapter, or null.
export function plChapterWeight({ priority = 'medium', boxFrac = 0, scorePct = null }) {
  const weak = scorePct === null || scorePct === undefined ? 0.25 : Math.max(0, Math.min(1, (100 - scorePct) / 100));
  const w = (PW[priority] || 2) * (1 + Math.max(0, Math.min(1, boxFrac)) + weak);
  const why = [`${PL_PRIORITIES[priority] || 'Medium'} priority`];
  if (boxFrac > 0) why.push(`${Math.round(boxFrac * 100)}% of its flashcards are in Box 1`);
  why.push(scorePct === null || scorePct === undefined ? 'not tested yet' : `last test score ${Math.round(scorePct)}%`);
  return { weight: Math.round(w * 100) / 100, reason: why.join(', ') };
}
export const plSessionsFor = (weight) => Math.max(1, Math.min(4, Math.round(weight / 1.5)));

// ------------------------------------------------------------------ plan
// goals: [{id, name, subjectId, date}] exams. chapters: [{id, subjectId, title, weight, reason}].
// keepTasks: tasks that stay (done tasks and the student's own), so the plan works around them.
export function plGeneratePlan({ today, goals, chapters, config, timetable = [], keepTasks = [], sessionMin = 30, horizonDays = 120, nowMin = 0 }) {
  const placed = [], report = [];
  for (const g of [...goals].filter((x) => plValidKey(x.date) && x.date > today).sort((a, b) => a.date.localeCompare(b.date))) {
    const chs = chapters.filter((c) => c.subjectId === g.subjectId).sort((a, b) => b.weight - a.weight);
    if (!chs.length) { report.push({ goalId: g.id, name: g.name, needed: 0, placed: 0, missing: 0, problem: 'This subject has no chapters yet.' }); continue; }
    const sessions = [];
    for (let pass = 0; pass < 4; pass++) for (const c of chs) if (plSessionsFor(c.weight) > pass) sessions.push({ c, pass });
    const last = Math.min(plDaysBetween(today, g.date) - 1, horizonDays), slots = [];
    for (let i = 0; i <= last; i++) {
      const date = plAddDays(today, i), busy = [...busyOf(keepTasks, date), ...busyOf(placed, date)];
      for (const [s, e] of plSlots(plFreeIntervals(date, config, timetable, busy), sessionMin, i === 0 ? nowMin : 0)) slots.push({ date, s, e });
    }
    const pick = sessions.length <= slots.length ? sessions.map((_, k) => Math.floor((k + 0.5) * slots.length / sessions.length)) : slots.map((_, k) => k);
    pick.forEach((si, k) => {
      const { c, pass } = sessions[k], sl = slots[si];
      placed.push({ date: sl.date, start: plFromMin(sl.s), end: plFromMin(sl.e), minutes: sessionMin, subjectId: c.subjectId, chapterId: c.id, activity: PL_ACTIVITIES[pass] || PL_ACTIVITIES[0],
        reason: `${c.reason}. Exam: ${g.name} on ${g.date}.`, goalId: g.id });
    });
    const missing = Math.max(0, sessions.length - slots.length);
    report.push({ goalId: g.id, name: g.name, needed: sessions.length, placed: Math.min(sessions.length, slots.length), missing, problem: !slots.length ? 'You have no free study hours before this exam.' : (missing ? 'There are not enough free hours before this exam for every session.' : '') });
  }
  return { tasks: placed.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)), report };
}

// ------------------------------------------------------------------ missed tasks
export const plIsMissed = (t, today, nowMin) => !t.deletedAt && t.status === 'todo' && (t.date < today || (t.date === today && plToMin(t.end) <= nowMin));
// Proposes new places for missed tasks. Earlier exams first, then higher weight. At most perDay moved tasks per day so they are spread out.
export function plRedistribute({ missed, today, nowMin, goals, config, timetable = [], keepTasks = [], perDay = 2, defaultDays = 14 }) {
  const moves = [], unplaced = [], taken = [], perDayCount = {};
  const deadline = (t) => { const g = goals.filter((x) => x.subjectId === t.subjectId && x.date > today).sort((a, b) => a.date.localeCompare(b.date))[0]; return g ? plAddDays(g.date, -1) : plAddDays(today, defaultDays); };
  const order = [...missed].sort((a, b) => deadline(a).localeCompare(deadline(b)) || (b.weight || 0) - (a.weight || 0) || a.date.localeCompare(b.date));
  for (const t of order) {
    const last = deadline(t), len = t.minutes || plToMin(t.end) - plToMin(t.start); let found = null;
    for (let d = today; d <= last && !found; d = plAddDays(d, 1)) {
      if ((perDayCount[d] || 0) >= perDay) continue;
      const free = plFreeIntervals(d, config, timetable, [...busyOf(keepTasks, d), ...taken.filter((x) => x.date === d)]);
      const sl = plSlots(free, len, d === today ? nowMin : 0)[0];
      if (sl) found = { date: d, start: plFromMin(sl[0]), end: plFromMin(sl[1]) };
    }
    if (found) { moves.push({ taskId: t.id, ...found }); taken.push(found); perDayCount[found.date] = (perDayCount[found.date] || 0) + 1; } else unplaced.push(t.id);
  }
  return { moves, unplaced };
}

// ------------------------------------------------------------------ Pomodoro
export function plPomodoro({ startedAt, work = 25, brk = 5 }, now = Date.now()) {
  const el = Math.max(0, Math.floor((now - startedAt) / 1000)), cyc = (work + brk) * 60, pos = el % cyc, n = Math.floor(el / cyc);
  const phase = pos < work * 60 ? 'work' : 'break';
  return { phase, remainingSec: phase === 'work' ? work * 60 - pos : cyc - pos, workDone: n + (phase === 'break' ? 1 : 0) };
}

// ------------------------------------------------------------------ calendar
export function plMonthGrid(year, month0) {
  const first = new Date(year, month0, 1), lead = (first.getDay() + 6) % 7, weeks = []; let cur = new Date(year, month0, 1 - lead);
  for (let w = 0; w < 6; w++) { const row = []; for (let i = 0; i < 7; i++) { row.push({ key: plDateKey(cur), inMonth: cur.getMonth() === month0 }); cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 1); } weeks.push(row); if (cur.getMonth() !== month0 && w >= 3) break; }
  return weeks;
}
export function plWeekKeys(anchor) { const start = plAddDays(anchor, -plWeekday(anchor)); return Array.from({ length: 7 }, (_, i) => plAddDays(start, i)); }

// ------------------------------------------------------------------ reading a timetable from text lines
const DAY_RE = /\b(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b/gi;
const dayIndex = (w) => ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'].indexOf(w.slice(0, 2).toLowerCase());
const RANGE_RE = /(\d{1,2})[:.](\d{2})\s*(am|pm)?\s*(?:-|to)\s*(\d{1,2})[:.](\d{2})\s*(am|pm)?/gi;
function to24(h, m, ap) { h = +h; if (ap) { const a = ap.toLowerCase(); if (a === 'pm' && h < 12) h += 12; if (a === 'am' && h === 12) h = 0; } return h * 60 + +m; }
function rangeOf(m) {
  let s = to24(m[1], m[2], m[3] || m[6]), e = to24(m[4], m[5], m[6]);
  if (m[6] && !m[3] && s > e) s -= 12 * 60;           // "11:00 - 1:00 pm"
  if (e <= s && e < 12 * 60) e += 12 * 60;            // "11:00-1:00" without am/pm
  return s >= 0 && e > s && e <= 24 * 60 && s < 24 * 60 ? { start: plFromMin(s), end: plFromMin(Math.min(e, 1439)) } : null;
}
const cleanTitle = (t) => t.replace(DAY_RE, ' ').replace(/^[\s:,;|\-–—]+|[\s:,;|\-–—]+$/g, '').replace(/\s+/g, ' ').trim();
// Every row is a guess the student must review. Returns { rows: [{day, start, end, title, sure}], notes: [] }.
export function plParseTimetable(lines) {
  const rows = [], notes = []; let columns = null, curDay = null;
  for (const raw of lines.map((l) => String(l).replace(/[–—]/g, '-').trim()).filter(Boolean)) {
    const days = [...raw.matchAll(DAY_RE)].map((m) => dayIndex(m[0])), ranges = [...raw.matchAll(RANGE_RE)].map((m) => ({ m, r: rangeOf(m) })).filter((x) => x.r);
    if (!ranges.length) {
      const uniq = [...new Set(days)];
      if (uniq.length >= 3 && !/\d/.test(raw) && raw.replace(DAY_RE, '').replace(/[\s,|:/\-]/g, '').length <= 12) { columns = days.slice(); curDay = null; }
      else if (uniq.length === 1 && raw.replace(DAY_RE, '').replace(/[\s,|:\-]/g, '').length <= 2) { curDay = uniq[0]; columns = null; }
      continue;
    }
    if (columns && ranges.length === 1 && days.length === 0) {
      const rest = raw.replace(ranges[0].m[0], ' ').trim(), cells = rest.split(/\s{2,}|\s\|\s|\t/).map((c) => c.trim()).filter((c) => c !== '');
      if (cells.length === columns.length) { cells.forEach((c, i) => { if (!/^[-–—.]+$/.test(c)) rows.push({ day: columns[i], ...ranges[0].r, title: c, sure: true }); }); }
      else notes.push(`Could not split this row into days: "${raw}". Add its lessons by hand.`);
      continue;
    }
    const day = days.length ? days[0] : curDay;
    ranges.forEach((x, i) => {
      const after = raw.slice(x.m.index + x.m[0].length, i + 1 < ranges.length ? ranges[i + 1].m.index : raw.length);
      const before = i === 0 ? raw.slice(0, x.m.index) : '';
      const title = cleanTitle(after) || cleanTitle(before);
      rows.push({ day: day ?? 0, ...x.r, title: title || 'Lesson', sure: day !== null && day !== undefined && !!title });
    });
    if (day === null || day === undefined) notes.push(`No day was found for "${raw}". It was put on Monday; check it.`);
  }
  return { rows, notes };
}
