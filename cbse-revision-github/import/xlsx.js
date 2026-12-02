import { readZip } from './zip.js';

const MAX_ROWS = 5000;

function xlsxXml(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('The spreadsheet contains damaged data.');
  return doc;
}
const colIndex = (ref) => { let n = 0; for (const ch of ref.replace(/[^A-Z]/gi, '').toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const texts = (el) => [...el.getElementsByTagName('t')].map((t) => t.textContent).join('');

export async function parseXlsx(buffer) {
  const zip = await readZip(buffer);
  const wbRaw = await zip.readText('xl/workbook.xml');
  if (!wbRaw) throw new Error('This does not look like an Excel (.xlsx) file.');
  const shared = [];
  const ssRaw = await zip.readText('xl/sharedStrings.xml');
  if (ssRaw) for (const si of xlsxXml(ssRaw).getElementsByTagName('si')) shared.push(texts(si));

  const relsRaw = await zip.readText('xl/_rels/workbook.xml.rels');
  const rels = new Map();
  if (relsRaw) for (const r of xlsxXml(relsRaw).getElementsByTagName('Relationship')) rels.set(r.getAttribute('Id'), r.getAttribute('Target'));

  const sheets = [];
  let order = 0;
  for (const s of xlsxXml(wbRaw).getElementsByTagName('sheet')) {
    order++;
    const rid = s.getAttribute('r:id') || [...s.attributes].find((a) => a.localName === 'id')?.value;
    let target = rels.get(rid) || `worksheets/sheet${order}.xml`;
    target = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.?\//, '');
    const raw = await zip.readText(target);
    if (!raw) continue;
    const rows = [];
    let truncated = false;
    for (const row of xlsxXml(raw).getElementsByTagName('row')) {
      if (rows.length >= MAX_ROWS) { truncated = true; break; }
      const cells = [];
      for (const c of row.getElementsByTagName('c')) {
        const idx = colIndex(c.getAttribute('r') || 'A1');
        const type = c.getAttribute('t');
        let value = '';
        if (type === 'inlineStr') value = texts(c);
        else {
          const v = c.getElementsByTagName('v')[0];
          if (v) value = type === 's' ? shared[Number(v.textContent)] ?? '' : v.textContent;
        }
        cells[idx] = value;
      }
      const filled = Array.from(cells, (x) => x ?? '');
      if (filled.some((x) => String(x).trim() !== '')) rows.push(filled);
    }
    sheets.push({ name: s.getAttribute('name') || `Sheet ${order}`, rows, truncated });
  }
  if (!sheets.length) throw new Error('No sheets were found in this workbook.');
  return sheets;
}
