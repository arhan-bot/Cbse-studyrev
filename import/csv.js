// CSV / TSV parser (quotes, escaped quotes, newlines inside quotes, BOM, comma/semicolon/tab detection).
export function detectDelimiter(text) {
  const first = text.split(/\r?\n/, 1)[0] || '';
  let best = ',', bestN = 0;
  for (const d of [',', ';', '\t']) {
    let n = 0, q = false;
    for (const ch of first) { if (ch === '"') q = !q; else if (ch === d && !q) n++; }
    if (n > bestN) { best = d; bestN = n; }
  }
  return best;
}

export function parseCsv(text, delimiter) {
  text = String(text).replace(/^\uFEFF/, '');
  const d = delimiter || detectDelimiter(text);
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false; }
      else field += c;
    } else if (c === '"' && field === '') inQuotes = true;
    else if (c === d) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((x) => x !== '') || row.length > 1) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((x) => x !== '') || row.length > 1) rows.push(row);
  return rows;
}

export function toCsv(rows) {
  const cell = (v) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheet formula injection
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

// If the first row has "question" and "answer" columns, returns the cards; otherwise null.
export function questionAnswerTable(rows) {
  if (rows.length < 2) return null;
  const head = rows[0].map((h) => String(h).trim().toLowerCase());
  const q = head.findIndex((h) => h === 'question' || h === 'front' || h === 'q');
  const a = head.findIndex((h) => h === 'answer' || h === 'back' || h === 'a');
  if (q < 0 || a < 0) return null;
  const col = (n) => head.indexOf(n);
  const cards = rows.slice(1).map((r) => ({
    question: String(r[q] ?? '').trim(), answer: String(r[a] ?? '').trim(),
    explanation: col('explanation') >= 0 ? String(r[col('explanation')] ?? '').trim() : '',
    hint: col('hint') >= 0 ? String(r[col('hint')] ?? '').trim() : '',
    format: col('format') >= 0 ? String(r[col('format')] ?? '').trim().toLowerCase() : '',
  })).filter((c) => c.question && c.answer);
  return cards.length ? cards : null;
}
