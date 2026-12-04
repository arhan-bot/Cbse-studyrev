// Typed notes: a small, safe markup. "# " "## " "### " headings, "- " bullets, "1. " numbered lists,
// plus the flashcard text rules (__underline__, $maths$). Everything is escaped.
import { renderRich } from './math.js';

export function renderNoteText(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  let html = '', list = null, para = [];
  const flushPara = () => { if (para.length) { html += `<p>${renderRich(para.join('\n'))}</p>`; para = []; } };
  const closeList = () => { if (list) { html += `</${list}>`; list = null; } };
  for (const raw of lines) {
    const line = raw.trimEnd();
    let m;
    if (!line.trim()) { flushPara(); closeList(); continue; }
    if ((m = line.match(/^(#{1,3})\s+(.+)$/))) { flushPara(); closeList(); const lvl = m[1].length + 1; html += `<h${lvl}>${renderRich(m[2])}</h${lvl}>`; }
    else if ((m = line.match(/^\s*[-*•]\s+(.+)$/))) { flushPara(); if (list !== 'ul') { closeList(); html += '<ul>'; list = 'ul'; } html += `<li>${renderRich(m[1])}</li>`; }
    else if ((m = line.match(/^\s*(\d{1,2})[.)]\s+(.+)$/))) { flushPara(); if (list !== 'ol') { closeList(); html += '<ol>'; list = 'ol'; } html += `<li>${renderRich(m[2])}</li>`; }
    else { closeList(); para.push(line); }
  }
  flushPara(); closeList();
  return html;
}
