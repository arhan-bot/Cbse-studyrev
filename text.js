// Plain text handling: decoding and a simple split into sections at headings.
export function decodeText(buffer) {
  let text = new TextDecoder('utf-8').decode(buffer).replace(/^\uFEFF/, '');
  if ((text.match(/\uFFFD/g) || []).length > 3) text = new TextDecoder('windows-1252').decode(buffer);
  return text;
}

export function normaliseText(text) {
  return String(text).replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

const HEADING = [
  /^#{1,3}\s+(.+)$/,
  /^((?:chapter|unit|topic|section|lesson)\s+[\w.-]+.*)$/i,
];
function allCapsHeading(line) {
  const t = line.trim();
  if (t.length < 4 || t.length > 70 || /[.?!,;]$/.test(t)) return false;
  const letters = t.replace(/[^A-Za-z]/g, '');
  return letters.length >= 4 && letters === letters.toUpperCase();
}

export function splitSections(text, fallbackTitle = 'Text') {
  const lines = normaliseText(text).split('\n');
  const sections = [];
  let current = { title: null, lines: [] };
  const flush = () => {
    const body = current.lines.join('\n').trim();
    if (body || current.title) sections.push({ title: current.title || fallbackTitle, text: body });
  };
  for (const line of lines) {
    let title = null;
    for (const re of HEADING) { const m = line.trim().match(re); if (m) { title = m[1].trim(); break; } }
    if (!title && allCapsHeading(line)) title = line.trim();
    if (title && line.trim().length <= 90) { flush(); current = { title, lines: [] }; }
    else current.lines.push(line);
  }
  flush();
  const useful = sections.filter((s) => s.text.length > 0);
  return useful.length ? useful : [{ title: fallbackTitle, text: normaliseText(text) }];
}
