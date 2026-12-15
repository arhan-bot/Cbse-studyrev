// Study reminders. They show when the app starts and while it stays open (there is no server, so nothing reaches a closed app).
import { dueSummary, getPlanConfig } from '../data/planner.js';
import { plNiceDate } from '../data/plan-calc.js';
import { showBanner } from './updates.js';

const rmTold = new Set();
async function rmNotify(body) {
  try { const c = await getPlanConfig(); if (c.notify && 'Notification' in window && Notification.permission === 'granted') new Notification('Study Planner', { body }); } catch { /* ignore */ }
}
async function rmCheck(first) {
  try {
    const s = await dueSummary();
    if (first) {
      const parts = [];
      if (s.todo.length) parts.push(`${s.todo.length} study task${s.todo.length === 1 ? '' : 's'} left today`);
      if (s.missed.length) parts.push(`${s.missed.length} missed`);
      if (s.exams.length) parts.push(`${s.exams[0].name} on ${plNiceDate(s.exams[0].date)}`);
      if (parts.length) {
        const text = `Study Planner: ${parts.join(' · ')}`;
        showBanner(text, [{ label: 'Open planner', primary: true, onClick: () => { location.hash = '#/planner'; } }, { label: 'Dismiss', onClick: () => {} }]); rmNotify(text);
      }
    }
    if (s.next && !rmTold.has(s.next.id)) {
      rmTold.add(s.next.id);
      const text = `Time to study at ${s.next.start}: ${s.next.activity}`;
      showBanner(text, [{ label: 'Open planner', primary: true, onClick: () => { location.hash = '#/planner'; } }, { label: 'Dismiss', onClick: () => {} }]); rmNotify(text);
    }
  } catch { /* reminders must never break the app */ }
}
export function startReminders() { rmCheck(true); setInterval(() => rmCheck(false), 60000); }
