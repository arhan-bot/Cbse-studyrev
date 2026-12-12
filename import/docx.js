import { readZip } from './zip.js';
import { splitSections } from './text.js';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

function docxXml(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('The document contains damaged text data.');
  return doc;
}

function paragraphText(p) {
  let out = '';
  for (const r of p.getElementsByTagNameNS(W, 'r')) {
    for (const node of r.children) {
      if (node.namespaceURI !== W) continue;
      if (node.localName === 't') out += node.textContent;
      else if (node.localName === 'tab') out += '\t';
      else if (node.localName === 'br') out += '\n';
    }
  }
  return out;
}

function styleName(p) {
  const ppr = [...p.children].find((c) => c.namespaceURI === W && c.localName === 'pPr');
  const style = ppr && [...ppr.children].find((c) => c.localName === 'pStyle');
  return style ? style.getAttributeNS(W, 'val') || style.getAttribute('w:val') || '' : '';
}

function headingLevel(p) {
  const ppr = [...p.children].find((c) => c.namespaceURI === W && c.localName === 'pPr');
  if (!ppr) return 0;
  const val = styleName(p);
  const m = val.match(/^Heading\s*(\d)$/i);
  if (m) return Number(m[1]);
  if (/^Title$/i.test(val)) return 1;
  const outline = [...ppr.children].find((c) => c.localName === 'outlineLvl');
  if (outline) return Number(outline.getAttributeNS(W, 'val') || outline.getAttribute('w:val') || 0) + 1;
  return 0;
}

export async function parseDocx(buffer) {
  const zip = await readZip(buffer);
  const raw = await zip.readText('word/document.xml');
  if (!raw) throw new Error('This does not look like a Word (.docx) document.');
  const body = docxXml(raw).getElementsByTagNameNS(W, 'body')[0];
  const sections = [];
  let current = { title: 'Document', lines: [] };
  const flush = () => { const t = current.lines.join('\n').trim(); if (t) sections.push({ title: current.title, text: t }); };
  let sawHeading = false;

  const addLine = (line) => { if (line.trim()) current.lines.push(line); };
  for (const node of body.children) {
    if (node.localName === 'p') {
      const text = paragraphText(node).trim();
      const level = headingLevel(node);
      if (level >= 1 && level <= 2 && text) { flush(); current = { title: text, lines: [] }; sawHeading = true; }
      else if (text) {
        const isList = node.getElementsByTagNameNS(W, 'numPr').length > 0 || /^List/i.test(styleName(node));
        addLine((isList ? '• ' : '') + text);
      }
    } else if (node.localName === 'tbl') {
      for (const tr of node.getElementsByTagNameNS(W, 'tr')) {
        const cells = [...tr.getElementsByTagNameNS(W, 'tc')].map((tc) => [...tc.getElementsByTagNameNS(W, 'p')].map((p) => paragraphText(p).trim()).filter(Boolean).join(' '));
        addLine(cells.join(' | '));
      }
    }
  }
  flush();
  const warnings = [];
  const images = zip.names.filter((n) => n.startsWith('word/media/')).length;
  if (images) warnings.push(`${images} image(s) in the document were not read. Only text is imported.`);
  if (!sections.length) throw new Error('No text was found in this document.');
  // No headings at all: try splitting by text-like headings so long documents are not one huge block.
  if (!sawHeading && sections.length === 1) return { sections: splitSections(sections[0].text, 'Document'), warnings };
  return { sections, warnings };
}
