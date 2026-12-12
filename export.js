import { toCsv } from '../import/csv.js';
import { writeZip } from '../import/zip.js';
import { listCards, FORMATS } from './flashcards.js';
import { listSubjects, listChapters, listTopics } from './curriculum-store.js';

export const EXPORT_HEADERS = ['Subject', 'Chapter', 'Topic', 'Format', 'Question', 'Answer', 'Explanation', 'Hint', 'Source', 'Source note', 'Box', 'Status', 'Attempts', 'Correct'];

async function nameMaps() {
  const subjects = [...(await listSubjects('11')), ...(await listSubjects('12'))];
  const sub = new Map(subjects.map((s) => [s.id, `Class ${s.classLevel} · ${s.name}`]));
  const chap = new Map(), top = new Map();
  for (const s of subjects) {
    for (const c of await listChapters(s.id)) {
      chap.set(c.id, (c.label ? c.label + ' · ' : '') + c.title);
      for (const t of await listTopics(c.id)) top.set(t.id, t.title);
    }
  }
  return { sub, chap, top };
}

// filter: { subjectId, chapterId, status } -> { headers, rows }
export async function buildExportRows(filter = {}) {
  const [cards, names] = await Promise.all([listCards(filter), nameMaps()]);
  const rows = cards.sort((a, b) => a.createdAt - b.createdAt).map((c) => [
    names.sub.get(c.subjectId) || '', names.chap.get(c.chapterId) || '', names.top.get(c.topicId) || '', FORMATS[c.format] || c.format,
    c.question, c.answer, c.explanation || '', c.hint || '', c.source || '', c.sourceNote || '', c.box, c.status, c.stats.attempts, c.stats.correct,
  ]);
  return { headers: EXPORT_HEADERS, rows, cards };
}

export const csvBlob = ({ headers, rows }) => new Blob(['\uFEFF' + toCsv([headers, ...rows])], { type: 'text/csv;charset=utf-8' });

// ---------------------------------------------------------------- Excel (.xlsx) written without a library
const xmlEsc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// eslint-disable-next-line no-control-regex
const cleanXml = (s) => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const colName = (i) => { let n = i + 1, s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

export function xlsxBytes({ headers, rows }, sheetName = 'Flashcards') {
  const cell = (v, r, c, header) => {
    const ref = colName(c) + (r + 1), style = header ? ' s="1"' : '';
    if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${style}><v>${v}</v></c>`;
    let text = cleanXml(v ?? '');
    if (/^[=+\-@]/.test(text)) text = "'" + text; // never let a cell become a formula
    return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xmlEsc(text)}</t></is></c>`;
  };
  const all = [headers, ...rows];
  const sheetRows = all.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(v, r, c, r === 0)).join('')}</row>`).join('');
  const widths = headers.map((_, i) => `<col min="${i + 1}" max="${i + 1}" width="${[4, 5, 6, 9].includes(i) ? 24 : i === 4 || i === 5 ? 50 : 16}" customWidth="1"/>`).join('');
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  return writeZip([
    { name: '[Content_Types].xml', data: head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
    { name: '_rels/.rels', data: head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: head + `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xmlEsc(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { name: 'xl/styles.xml', data: head + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>' },
    { name: 'xl/worksheets/sheet1.xml', data: head + `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths}</cols><sheetData>${sheetRows}</sheetData></worksheet>` },
  ]);
}
export const xlsxBlob = (data) => new Blob([xlsxBytes(data)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
