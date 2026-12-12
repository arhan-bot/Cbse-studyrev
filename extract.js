import { decodeText, splitSections, normaliseText } from './text.js';
import { parseCsv, questionAnswerTable } from './csv.js';
import { parseDocx } from './docx.js';
import { parsePptx } from './pptx.js';
import { parseXlsx } from './xlsx.js';

export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_TOTAL_CHARS = 400000;
export const ACCEPT = '.txt,.md,.csv,.tsv,.xlsx,.docx,.pptx,.pdf,.jpg,.jpeg,.png';
export const needsOcrFlow = (name) => ['pdf', 'jpg', 'jpeg', 'png'].includes(ext(name));

const ext = (name) => (String(name).toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || '';

const rowsToText = (rows) => rows.map((r) => r.map((c) => String(c).trim()).join(' | ')).join('\n');

// Returns { type, sections:[{title,text}], table: [{question,answer,...}] | null, warnings: [] }
export async function extractFile(file) {
  const e = ext(file.name);
  if (file.size > MAX_FILE_BYTES) throw new Error('This file is larger than 25 MB. Split it into smaller files.');
  if (file.size === 0) throw new Error('This file is empty.');
  if (needsOcrFlow(file.name)) throw new Error('PDFs and photos are opened on their own screen, not here.');
  if (['doc', 'ppt', 'xls'].includes(e)) throw new Error(`Old .${e} files are not supported. Open it and save as .${e}x first.`);
  const buffer = await file.arrayBuffer();
  let result;

  if (e === 'txt' || e === 'md') {
    result = { type: 'text', sections: splitSections(decodeText(buffer)), table: null, warnings: [] };
  } else if (e === 'csv' || e === 'tsv') {
    const rows = parseCsv(decodeText(buffer), e === 'tsv' ? '\t' : undefined);
    if (!rows.length) throw new Error('No rows were found in this file.');
    result = { type: 'table', sections: [{ title: file.name.replace(/\.\w+$/, ''), text: rowsToText(rows) }], table: questionAnswerTable(rows), warnings: [] };
  } else if (e === 'xlsx') {
    const sheets = await parseXlsx(buffer);
    const warnings = sheets.filter((s) => s.truncated).map((s) => `Sheet "${s.name}" was cut after ${sheets[0].rows.length} rows.`);
    const table = sheets.map((s) => questionAnswerTable(s.rows)).find(Boolean) || null;
    result = { type: 'table', sections: sheets.map((s) => ({ title: s.name, text: rowsToText(s.rows) })).filter((s) => s.text), table, warnings };
  } else if (e === 'docx') {
    result = { type: 'document', table: null, ...(await parseDocx(buffer)) };
  } else if (e === 'pptx') {
    result = { type: 'slides', table: null, ...(await parsePptx(buffer)) };
  } else {
    throw new Error(`.${e || 'this'} files are not supported. Use .txt, .csv, .xlsx, .docx, .pptx, .pdf, .jpg or .png.`);
  }

  // Cap the total size so one huge file cannot freeze the app.
  let total = 0;
  const kept = [];
  for (const s of result.sections) {
    const text = normaliseText(s.text);
    if (!text) continue;
    if (total + text.length > MAX_TOTAL_CHARS) { result.warnings.push('The file is very long, so the last sections were left out.'); break; }
    total += text.length;
    kept.push({ title: String(s.title || 'Section').slice(0, 160), text });
  }
  if (!kept.length && !result.table) throw new Error('No readable text was found in this file.');
  result.sections = kept;
  return result;
}
