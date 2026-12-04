import { readZip } from './zip.js';

const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const P = 'http://schemas.openxmlformats.org/presentationml/2006/main';

function pptxXml(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('A slide contains damaged text data.');
  return doc;
}

function shapeParagraphs(sp) {
  return [...sp.getElementsByTagNameNS(A, 'p')].map((p) => [...p.getElementsByTagNameNS(A, 't')].map((t) => t.textContent).join('')).map((s) => s.trim()).filter(Boolean);
}

function placeholderType(sp) {
  const ph = sp.getElementsByTagNameNS(P, 'ph')[0];
  return ph ? ph.getAttribute('type') || 'body' : null;
}

function slideContent(doc) {
  let title = '';
  const lines = [];
  for (const sp of doc.getElementsByTagNameNS(P, 'sp')) {
    const type = placeholderType(sp);
    if (type === 'sldNum' || type === 'ftr' || type === 'dt') continue;
    const paras = shapeParagraphs(sp);
    if (!paras.length) continue;
    if ((type === 'title' || type === 'ctrTitle') && !title) title = paras.join(' ');
    else lines.push(...paras);
  }
  return { title, lines };
}

export async function parsePptx(buffer) {
  const zip = await readZip(buffer);
  const slideNames = zip.names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => Number(a.match(/(\d+)\.xml$/)[1]) - Number(b.match(/(\d+)\.xml$/)[1]));
  if (!slideNames.length) throw new Error('This does not look like a PowerPoint (.pptx) file.');
  const sections = [];
  for (const name of slideNames) {
    const n = Number(name.match(/(\d+)\.xml$/)[1]);
    const { title, lines } = slideContent(pptxXml(await zip.readText(name)));
    const notesRaw = await zip.readText(`ppt/notesSlides/notesSlide${n}.xml`);
    const notes = notesRaw ? slideContent(pptxXml(notesRaw)).lines.filter((l) => !/^\d+$/.test(l)) : [];
    const text = [...lines, ...(notes.length ? ['Speaker notes:', ...notes] : [])].join('\n').trim();
    if (!title && !text) continue;
    sections.push({ title: `Slide ${n}${title ? ': ' + title : ''}`, text: text || title });
  }
  if (!sections.length) throw new Error('No text was found in this presentation.');
  const images = zip.names.filter((x) => x.startsWith('ppt/media/')).length;
  return { sections, warnings: images ? [`${images} picture(s) in the slides were not read. Only text is imported.`] : [] };
}
