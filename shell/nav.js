// The 13 sections from the specification, in order.
// `quick` marks the four sections shown in the phone tab bar (a fifth tab opens "More").
const I = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

export const SECTIONS = [
  { id: 'dashboard',  label: 'Dashboard',            quick: true, short: 'Home',  icon: I('<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>') },
  { id: 'subjects',   label: 'My Subjects',          icon: I('<path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>') },
  { id: 'chapters',   label: 'My Chapters',          icon: I('<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>') },
  { id: 'flashcards', label: 'Flashcards / Revision', quick: true, short: 'Revise', icon: I('<rect x="3" y="6" width="14" height="12" rx="2"/><path d="M7 3h12a2 2 0 0 1 2 2v10"/>') },
  { id: 'notes',      label: 'My Notes',             quick: true, short: 'Notes',  icon: I('<path d="M5 3h10l4 4v14H5z"/><path d="M14 3v5h5M8 13h8M8 17h6"/>') },
  { id: 'questions',  label: 'Question Bank',        icon: I('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01"/>') },
  { id: 'answers',    label: 'Answer Writing',       icon: I('<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>') },
  { id: 'exams',      label: 'Examination Mode',     icon: I('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 11h6M9 15h4"/>') },
  { id: 'planner',    label: 'Study Planner',        quick: true, short: 'Planner',  icon: I('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>') },
  { id: 'formulas',   label: 'Formula Library',      icon: I('<path d="M18 5H7l6 7-6 7h11"/>') },
  { id: 'progress',   label: 'Progress and Reports', icon: I('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>') },
  { id: 'data',       label: 'Import and Export',    icon: I('<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>') },
  { id: 'settings',   label: 'Settings',             icon: I('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>') },
];

export const MORE_ICON = I('<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>');
